import { createHash } from "node:crypto";
import type { Sql } from "@rarebird/db";
import type { AttentionAssessment, AttentionCandidate, AttentionAssessmentFeedResponse, EmergingEvent } from "@rarebird/contracts";
import { emergingPriority } from "./emerging-events.js";
import { freezeEmergingReference, initialEmergingOutcomes, settleEmergingOutcomes, type EmergingOutcome, type EmergingReference } from "./emerging-outcomes.js";

export const EMERGING_JOURNAL_LIMITS = { entries: 10000, days: 30, inserts: 8, due: 32, bytes: 16384 } as const;
const iso = (n: number) => new Date(n).toISOString();
const decode = <T>(v: unknown): T => (typeof v === "string" ? JSON.parse(v) : v) as T;
const hash = (v: unknown) => createHash("sha256").update(JSON.stringify(v)).digest("hex");
type DecisionSnapshot = { qualifies: boolean; status: EmergingEvent["status"] | "no_news_context"; report_id: string | null;
  priority: number | null; response: EmergingEvent["market_response"]; assessed_at: string;
  baseline: { attention_score: number | null; rank: number | null; candidate_set: "same_evaluated_batch" };
  latency: EmergingEvent["latency"] | null; request_hash: string | null };
type QualifiedSnapshot = DecisionSnapshot & { reference: EmergingReference | null; outcomes: EmergingOutcome[] };
type JournalRecord = { policy: "emerging-prospective-v1"; emerging: EmergingEvent | null; finding: string; nonqualifier_reason: string | null;
  first_decision: DecisionSnapshot; first_qualified: QualifiedSnapshot | null; false_alert_review: "unreviewed" | "confirmed_false_alert" | "reviewed_not_false";
  ranking_comparison: { top_n: 3; scope: "same_evaluated_batch"; incumbent_first_top_at: string | null; emerging_first_top_at: string | null; lead_time_ms: number | null; censored: boolean };
  first_reaction_observed_at: string | null; qualification_to_reaction_ms: number | null;
  first_latency: EmergingEvent["latency"] | null; reference: EmergingReference | null; outcomes: EmergingOutcome[];
  baseline: { attention_score: number | null; rank: number | null; candidate_set: "same_evaluated_batch" }; priority: number | null;
  request_hash: string | null; context_omitted?: "size_limit"; context_json_sha256?: string; emerging_summary?: Omit<EmergingEvent, "context" | "limitations" | "significance"> };
export type EmergingJournalEntry = { candidate: AttentionCandidate; assessment: AttentionAssessment | null; emerging?: EmergingEvent; request_hash?: string };
const nextDue = (record: JournalRecord) => [...record.outcomes, ...(record.first_qualified?.outcomes ?? [])]
  .filter(o => o.status === "pending").map(o => o.due_at).sort()[0] ?? null;
/** No GET calls this routine. The worker lease and transaction serialize updates and bounded pruning.
 * Reassessments are not new samples; only a source-content change plus substantive_update advances revision. */
export async function writeEmergingJournal(sql: Sql, entries: EmergingJournalEntry[], now: number): Promise<void> {
  if (entries.length > EMERGING_JOURNAL_LIMITS.inserts) throw new Error("emerging_journal_batch_too_large");
  // Recreate the incumbent publication gate, not the integrated policy's bypass for
  // source-qualified news. Preserve a rejected incumbent's raw score, but never give it a rank.
  const baseline = entries.filter(e => e.assessment && (e.candidate.market?.unusual ||
    (e.assessment.jev.scores?.meaningful ?? -1) >= .5 && (e.assessment.jev.scores?.current_attention ?? -1) >= .5))
    .sort((a, b) => b.assessment!.attention_score - a.assessment!.attention_score || a.candidate.beat_id.localeCompare(b.candidate.beat_id));
  const qualifying = entries.filter(e => e.emerging?.qualifies).sort((a, b) => emergingPriority(b.emerging!) - emergingPriority(a.emerging!) || a.candidate.beat_id.localeCompare(b.candidate.beat_id));
  for (const entry of entries) {
    const { candidate, assessment, emerging } = entry;
    const eventKey = emerging?.event_key ?? (candidate.news[0]?.event_id ? `event:${candidate.news[0].event_id}` : candidate.news[0] ? `report:${candidate.news[0].report_id}` : `market:${candidate.market?.detector ?? "unknown"}`);
    const id = `ej_${hash([candidate.beat_id, eventKey]).slice(0, 32)}`;
    // Timestamp churn and market moves cannot turn another assessment into a new fact.
    const content = hash(emerging ? [emerging.context.report.title, emerging.context.report.excerpt, emerging.context.report.source, emerging.context.report.url] : [candidate.news.map(n => [n.report_id, n.title])]);
    const rows = await sql.unsafe<Array<{ content_hash: string; record: unknown }>>("select content_hash,record from public.attention_event_journal where id=$1", [id]);
    const previous = rows[0], old = previous ? decode<JournalRecord>(previous.record) : null;
    const substantive = Boolean(previous && emerging?.substantive_update && content !== previous.content_hash);
    const reference = old?.reference ?? (old ? null : await freezeEmergingReference(sql, candidate, now));
    const decision: DecisionSnapshot = { qualifies: emerging?.qualifies ?? false, status: emerging?.status ?? "no_news_context",
      report_id: emerging?.report_id ?? null, priority: emerging ? emergingPriority(emerging) : null, response: emerging?.market_response ?? "unknown", assessed_at: iso(now),
      baseline: { attention_score: assessment?.attention_score ?? null, rank: baseline.includes(entry) ? baseline.indexOf(entry) + 1 : null, candidate_set: "same_evaluated_batch" },
      latency: emerging?.latency ?? null, request_hash: entry.request_hash ?? assessment?.jev.request_hash ?? null };
    let firstQualified = old?.first_qualified ?? null;
    if (!firstQualified && emerging?.qualifies) {
      // A later qualifier is a different prospective entry clock, never relabel the
      // first rejected assessment's reference, outcome due dates or discovery latency.
      const qualifiedReference = old ? await freezeEmergingReference(sql, candidate, now) : reference;
      firstQualified = { ...decision, reference: qualifiedReference, outcomes: initialEmergingOutcomes(now, qualifiedReference) };
    }
    const currentEmergingRank = emerging?.qualifies ? qualifying.indexOf(entry) + 1 : null;
    const incumbentTopAt = old?.ranking_comparison?.incumbent_first_top_at ?? (decision.baseline.rank !== null && decision.baseline.rank <= 3 && assessment ? iso(now) : null);
    const emergingTopAt = old?.ranking_comparison?.emerging_first_top_at ?? (currentEmergingRank !== null && currentEmergingRank <= 3 ? iso(now) : null);
    const reactionAt = old?.first_reaction_observed_at ?? (emerging?.market_response === "reaction_underway" ? iso(now) : null);
    const reactionDelay = firstQualified && reactionAt && Date.parse(reactionAt) >= Date.parse(firstQualified.assessed_at)
      ? Date.parse(reactionAt) - Date.parse(firstQualified.assessed_at) : null;
    const record: JournalRecord = { policy: "emerging-prospective-v1", emerging: emerging ?? null,
      first_decision: old?.first_decision ?? decision, first_qualified: firstQualified, false_alert_review: old?.false_alert_review === "confirmed_false_alert" || old?.false_alert_review === "reviewed_not_false" ? old.false_alert_review : "unreviewed",
      ranking_comparison: { top_n: 3, scope: "same_evaluated_batch", incumbent_first_top_at: incumbentTopAt, emerging_first_top_at: emergingTopAt,
        lead_time_ms: incumbentTopAt && emergingTopAt ? Date.parse(incumbentTopAt) - Date.parse(emergingTopAt) : null, censored: !incumbentTopAt || !emergingTopAt },
      first_reaction_observed_at: reactionAt, qualification_to_reaction_ms: reactionDelay,
      finding: assessment?.finding ?? "not_published", nonqualifier_reason: emerging?.qualifies ? null : emerging ? "insufficient_source_context_or_judgments" : "no_supported_news_context",
      first_latency: old ? old.first_latency : emerging?.latency ?? null, reference,
      outcomes: old?.outcomes ?? initialEmergingOutcomes(now, reference),
      baseline: old?.baseline ?? { attention_score: assessment?.attention_score ?? null, rank: baseline.includes(entry) ? baseline.indexOf(entry) + 1 : null, candidate_set: "same_evaluated_batch" },
      priority: emerging ? emergingPriority(emerging) : null, request_hash: entry.request_hash ?? assessment?.jev.request_hash ?? null };
    // Full exact paid input remains in typesafe_request_data. Never silently truncate quotes
    // or fail an already-paid assessment solely because its separate research journal is small.
    if (Buffer.byteLength(JSON.stringify(record)) > EMERGING_JOURNAL_LIMITS.bytes - 1024 && emerging) {
      const { context, limitations: _limitations, significance: _significance, ...summary } = emerging;
      record.emerging = null;
      record.context_omitted = "size_limit";
      record.context_json_sha256 = hash(context);
      record.emerging_summary = summary;
    }
    const due = nextDue(record);
    await sql.unsafe(`insert into public.attention_event_journal(id,beat_id,asset,event_key,content_hash,first_assessed_at,updated_at,qualifying,baseline_score,baseline_rank,emerging_rank,next_due_at,record)
      values($1,$2,$3,$4,$5,$6,$6,$7,$8,$9,$10,$11,$12::jsonb)
      on conflict(id) do update set revision=attention_event_journal.revision+case when $13::boolean then 1 else 0 end,content_hash=excluded.content_hash,updated_at=excluded.updated_at,
      qualifying=attention_event_journal.qualifying or excluded.qualifying,emerging_rank=excluded.emerging_rank,next_due_at=excluded.next_due_at,record=excluded.record`,
    [id, candidate.beat_id, candidate.asset, eventKey, content, iso(now), firstQualified !== null, record.baseline.attention_score,
      record.baseline.rank, currentEmergingRank, due, record, substantive]);
  }
  await sql.unsafe(`delete from public.attention_event_journal where first_assessed_at<to_timestamp($1)-interval '30 days'`, [now / 1000]);
  await sql.unsafe(`delete from public.attention_event_journal where id in (select id from public.attention_event_journal order by updated_at desc,id offset 10000)`);
}
export async function maintainEmergingOutcomes(sql: Sql, now: number): Promise<void> {
  const rows = await sql.unsafe<Array<{ id: string; record: unknown }>>(`select id,record from public.attention_event_journal where next_due_at<=to_timestamp($1) order by next_due_at,id limit 32`, [now / 1000]);
  for (const row of rows) {
    const record = decode<JournalRecord>(row.record);
    record.outcomes = await settleEmergingOutcomes(sql, record.reference, record.outcomes, now);
    if (record.first_qualified) {
      record.first_qualified.outcomes = record.first_qualified.assessed_at === record.first_decision?.assessed_at
        ? record.outcomes.map(o => ({ ...o }))
        : await settleEmergingOutcomes(sql, record.first_qualified.reference, record.first_qualified.outcomes, now);
    }
    const due = nextDue(record);
    await sql.unsafe("update public.attention_event_journal set record=$2::jsonb,next_due_at=$3 where id=$1", [row.id, record, due]);
  }
  // Maintenance runs even when no asset is due for another paid assessment.
  await sql.unsafe("delete from public.attention_event_journal where first_assessed_at<to_timestamp($1)-interval '30 days'", [now / 1000]);
  await sql.unsafe("delete from public.attention_event_journal where id in (select id from public.attention_event_journal order by updated_at desc,id offset 10000)");
}
/** Bounded retained-cohort counts, not hit rate, a causal counterfactual or profit claims. */
export async function readEmergingEvaluation(sql: Sql, now: number, query: { asset?: "equity" | "crypto"; beat_id?: string } = {}): Promise<NonNullable<AttentionAssessmentFeedResponse["evaluation"]> | undefined> {
  try {
    const [tracking, counts, outcomes] = await Promise.all([
      sql.unsafe<Array<{ started_at: string | Date }>>("select started_at from public.attention_event_tracking where singleton"),
      sql.unsafe<Array<{ entries: string; qualifying: string; nonqualifying: string; paired_entries: string; censored_entries: string; mean_lead_time_ms: number | null; reviewed: string; false_alerts: string; unreviewed: string }>>(`select count(*)::text as entries,count(*) filter(where qualifying)::text as qualifying,count(*) filter(where not qualifying)::text as nonqualifying,
        count(*) filter(where record#>>'{ranking_comparison,lead_time_ms}' is not null)::text as paired_entries,
        count(*) filter(where record#>>'{ranking_comparison,lead_time_ms}' is null)::text as censored_entries,
        avg((record#>>'{ranking_comparison,lead_time_ms}')::double precision) as mean_lead_time_ms,
        count(*) filter(where record->>'false_alert_review' in ('confirmed_false_alert','reviewed_not_false'))::text as reviewed,
        count(*) filter(where record->>'false_alert_review'='confirmed_false_alert')::text as false_alerts,
        count(*) filter(where coalesce(record->>'false_alert_review','unreviewed')='unreviewed')::text as unreviewed
        from public.attention_event_journal where first_assessed_at>=to_timestamp($1)-interval '30 days' and first_assessed_at<=to_timestamp($1)
        and ($2::text is null or asset=$2) and ($3::text is null or beat_id=$3)`, [now / 1000, query.asset ?? null, query.beat_id ?? null]),
      sql.unsafe<Array<{ cohort: string; status: string; n: string }>>(`select c.cohort,o->>'status' as status,count(*)::text as n from public.attention_event_journal
        cross join lateral (select 'initial' as cohort,record->'outcomes' as outcomes
          union all select 'qualified' as cohort,record->'first_qualified'->'outcomes' as outcomes) c
        cross join lateral jsonb_array_elements(coalesce(c.outcomes,'[]'::jsonb)) o
        where first_assessed_at>=to_timestamp($1)-interval '30 days' and first_assessed_at<=to_timestamp($1)
        and ($2::text is null or asset=$2) and ($3::text is null or beat_id=$3) group by c.cohort,o->>'status'`, [now / 1000, query.asset ?? null, query.beat_id ?? null]),
    ]);
    const count = counts[0];
    const cohortCounts = (cohort: string) => ({ observed: Number(outcomes.find(o => o.cohort === cohort && o.status === "observed")?.n ?? 0),
      pending: Number(outcomes.find(o => o.cohort === cohort && o.status === "pending")?.n ?? 0), missing: Number(outcomes.find(o => o.cohort === cohort && o.status === "missing")?.n ?? 0) });
    return { tracking_started_at: tracking[0] ? new Date(tracking[0].started_at).toISOString() : null, retention_days: 30,
      entries: Number(count?.entries ?? 0), qualifying: Number(count?.qualifying ?? 0), nonqualifying: Number(count?.nonqualifying ?? 0),
      outcomes: cohortCounts("initial"), qualified_outcomes: cohortCounts("qualified"),
      ranking_comparison: { top_n: 3, scope: "same_evaluated_batch", paired_entries: Number(count?.paired_entries ?? 0),
        censored_entries: Number(count?.censored_entries ?? 0), mean_lead_time_ms: count?.mean_lead_time_ms ?? null },
      false_alert_reviews: { reviewed: Number(count?.reviewed ?? 0), false_alerts: Number(count?.false_alerts ?? 0), unreviewed: Number(count?.unreviewed ?? 0) },
      baseline_comparison: "prospective_same_candidate_set" };
  } catch { return undefined; }
}
