import { usefulAttentionEvidence } from "@rarebird/contracts";
import { newsDiscoveries, currentNewsDiscoveries } from "./attention-news-discovery.js";
import { randomUUID } from "node:crypto";
import { db, env, hasDatabaseEnv, type Sql } from "@rarebird/db";
import { AttentionAssessmentQuerySchema, AttentionAssessmentSchema, AttentionAssessmentFeedResponseSchema, type AttentionAssessment, type AttentionAssessmentFeedResponse, type AttentionCandidate } from "@rarebird/contracts";
import { buildAttentionInput, candidateFingerprint, composeAttentionAssessment, prepareAttentionCandidate, rankAttentionAssessments } from "./attention-assessment.js";
import { explainAttentionEvidence } from "./attention-explanation.js";
import { trackAttentionDiscovery } from "./attention-discovery.js";
import { loadAttentionCandidates } from "./attention-assessment-sources.js";
import { evaluateTypeSafeTyped } from "./typesafe.js";
import { composeEmergingEvent } from "./emerging-events.js";
import { maintainEmergingOutcomes, readEmergingEvaluation, writeEmergingJournal } from "./emerging-journal.js";
import { eventConfig } from "./event-flow.js";
import { NewsError } from "./news.js";

const iso = (n: number) => new Date(n).toISOString();
const json = (value: unknown) => JSON.parse(JSON.stringify(value));
const decode = <T>(value: unknown): T => (typeof value === "string" ? JSON.parse(value) : value) as T;
const LIMITATIONS = [
  "Discovery order discounts continuing evidence with a 30-minute half-life and 35% weight floor; raw Jev attention scores stay unchanged. Routine reassessments do not reset the meaningful-change clock. Tracking is prospective, not a reconstruction of historical first detection.",
  "Asset-level Jev judgments combine saved market observations and bounded deduplicated headline evidence. Semantic assessments are not verified causes, probabilities of a future return or trading instructions.",
  "Stock, venue-pilot and broad crypto movement screens have different coverage and baselines. The broad hourly crypto screen is an uncalibrated magnitude/Bitcoin-relative heuristic, not a historical anomaly test. Missing data stays unknown.",
  "Only a bounded subset is evaluated per background run. No full-market continuous coverage, full article text or comprehensive news search is claimed. Missing matched reporting does not mean there is no explanation.",
  "Scores are heuristic attention indices. Assessments expire with their evidence and are never refreshed by a public read. GET, MCP and questions do not invoke inference, start collection, send notifications or place trades.",
  "The bounded event log is prospective from its tracking start and includes nonqualifying findings. Empty/new cohorts establish neither accuracy nor a false-alert rate or useful lead time. Initial all-event outcomes and first-qualified outcomes freeze separate entry clocks; later qualification never relabels an earlier rejected reference. Baseline ranks and top-three lead times compare the same evaluated batch only, not first public disclosure, a full-market ranking, a randomized or causal counterfactual. Missing paired top-three observations are censored. False-alert counts are unreviewed unless explicit review evidence exists; zero reviewed cases cannot establish zero false alerts. Outcomes are observed close-to-close measurements before costs, not filled trades or profit.",
];
const empty = (now: number): AttentionAssessmentFeedResponse => ({ status: "unavailable", policy: "combined-asset-attention", version: "1", generated_at: iso(now), valid_until: iso(now + 60_000), ranking: [],
  coverage: { candidate_assets: 0, evaluated_assets: 0, market_assets: 0, news_assets: 0, excluded_assets: 0, truncated: false, worker_status: "unavailable", worker_last_success_at: null }, limitations: LIMITATIONS });

/** Canonical read for humans, agents and ASK. Neither source fetches nor Jev calls occur here. */
export async function readAttentionAssessments(raw: unknown = {}, options: { sql?: Sql; now?: number } = {}): Promise<AttentionAssessmentFeedResponse> {
  const parsed = AttentionAssessmentQuerySchema.safeParse(raw);
  if (!parsed.success) throw new NewsError("invalid_request", "Use asset equity/crypto, optional exact beat_id, and limit 1–50.", 400);
  const now = options.now ?? Date.now(), output = empty(now), query = parsed.data;
  if (!options.sql && !hasDatabaseEnv()) return output;
  try {
    const sql = options.sql ?? db();
    const [states, records] = await Promise.all([
      sql.unsafe<Array<{ status: string; last_success_at: Date | string | null; coverage: unknown }>>("select status,last_success_at,coverage from public.attention_assessment_state where singleton"),
      sql.unsafe<Array<{ record: unknown }>>(`select record from public.attention_assessments where record is not null
        and expires_at>to_timestamp($1) and evaluated_at<=to_timestamp($1)
        and ($2::text is null or asset=$2) and ($3::text is null or beat_id=$3)
        order by attention_score desc,beat_id limit 2000`, [now / 1000, query.asset ?? null, query.beat_id ?? null]),
    ]);
    const state = states[0];
    const stored = state?.coverage ? decode<Partial<AttentionAssessmentFeedResponse["coverage"]> & { emerging_evaluation?: unknown; news_discoveries?: unknown }>(state.coverage) : {};
    const { emerging_evaluation, news_discoveries, ...saved } = stored;
    if (Array.isArray(news_discoveries)) output.news_discoveries = currentNewsDiscoveries(news_discoveries, now, query.asset, query.beat_id, query.limit);
    const evaluation = AttentionAssessmentFeedResponseSchema.shape.evaluation.safeParse(emerging_evaluation);
    if (evaluation.success && evaluation.data) output.evaluation = evaluation.data;
    const last = state?.last_success_at ? new Date(state.last_success_at).toISOString() : null;
    output.limitations = [...LIMITATIONS, ...(Array.isArray(saved.notes) ? saved.notes : [])];
    output.coverage = { ...output.coverage, ...saved, worker_status: state?.status ?? "awaiting_scan", worker_last_success_at: last };
    const valid = records.flatMap(row => {
      const parsed = AttentionAssessmentSchema.safeParse(decode(row.record));
      if (!parsed.success) return [];
      const a = parsed.data, marketValid = !a.market || Date.parse(a.market.expires_at) > now && Date.parse(a.market.observed_at) <= now && Date.parse(a.market.known_at) <= now;
      const newsValid = a.news.every(n => usefulAttentionEvidence(a.beat_id, n) && Date.parse(n.published_at) <= now && now - Date.parse(n.published_at) < 24 * 3600_000 && (n.known_at === null || Date.parse(n.known_at) <= now));
      // Withhold obsolete broad watches until the worker reassesses with the corrected inputs.
      const broad = a.market?.detector.startsWith("crypto-hourly-movement-heuristic-");
      const obsoleteWatch = broad && a.market?.unusual && Math.abs(a.market.return_percent ?? 0) < .5;
      return !obsoleteWatch && marketValid && newsValid && Date.parse(a.expires_at) > now && Date.parse(a.evaluated_at) <= now ? [{ ...a, ...explainAttentionEvidence(a) }] : [];
    });
    output.ranking = rankAttentionAssessments(valid, now).slice(0, query.limit);
    output.valid_until = iso(Math.min(now + 60_000, ...output.ranking.map(a => Date.parse(a.expires_at)), ...(output.news_discoveries ?? []).map(n => Date.parse(n.expires_at))));
    const workerFresh = last !== null && Date.parse(last) <= now && now - Date.parse(last) < 6 * 60_000;
    output.status = !workerFresh || state?.status !== "ready" || output.coverage.truncated ? "partial" : (output.ranking.length || output.news_discoveries?.length) ? "ready" : "empty";
    return output;
  } catch { return output; }
}

type Attempt = { beat_id: string; input_hash: string; attempted_at: string | Date; attempt_status: string; expires_at: string | Date | null; record?: unknown };
/** First choose unusual moves independently, then news-led candidates. Each lane rotates least-recently evaluated assets. */
export function selectAttentionBatch(candidates: AttentionCandidate[], attempts: Attempt[], now: number, limit = 8): AttentionCandidate[] {
  const byId = new Map(attempts.map(row => [row.beat_id, row]));
  const due = candidates.filter(c => {
    const previous = byId.get(c.beat_id); if (!previous) return true;
    const age = now - Date.parse(String(previous.attempted_at));
    // Never repeat an ambiguous paid attempt for the same input; new input still backs off after failure.
    if (["running", "failed"].includes(previous.attempt_status) && (previous.input_hash === candidateFingerprint(c) || age < 10 * 60_000)) return false;
    if (age < 2 * 60_000) return false;
    return previous.input_hash !== candidateFingerprint(c) || age >= 5 * 60_000;
  });
  const oldest = (a: AttentionCandidate, b: AttentionCandidate) => (Date.parse(String(byId.get(a.beat_id)?.attempted_at ?? "")) || 0) - (Date.parse(String(byId.get(b.beat_id)?.attempted_at ?? "")) || 0)
    || a.beat_id.localeCompare(b.beat_id);
  if (limit === 1) return due.sort(oldest).slice(0, 1);
  // Retrieval priority is not the published Jev score. Keep the strongest current
  // observations alive while rotating other assets; pure oldest-first would let a
  // long tail of never-assessed headlines starve important five-minute watches.
  const priority = (c: AttentionCandidate) => Math.max(
    ...c.news.map(n => n.identity * n.relevance * n.novelty * n.materiality * 2 ** (-Math.max(0, now - Date.parse(n.published_at)) / (2 * 3600_000))),
    c.market?.unusual ? Math.max(Math.min(Math.abs(c.market.residual_z ?? 0) / 5, 1),
      Math.min((c.market.relative_volume ?? 0) / 4, 1), Math.min(Math.abs(c.market.return_percent ?? 0) / 3, 1)) : 0);
  const take = (lane: AttentionCandidate[], size: number) => {
    const strong = [...lane].sort((a, b) => priority(b) - priority(a) || oldest(a, b)).slice(0, Math.ceil(size / 4));
    const waiting = lane.filter(c => !strong.includes(c)).sort(oldest);
    // Alternate classes inside the rotation lane when both have waiting assets.
    const queues: [AttentionCandidate[], AttentionCandidate[]] = [waiting.filter(c => c.asset === "equity"), waiting.filter(c => c.asset === "crypto")];
    if (queues[0][0] && queues[1][0] && oldest(queues[0][0], queues[1][0]) > 0) queues.reverse();
    const rotating: AttentionCandidate[] = [];
    while (rotating.length < size - strong.length && queues.some(q => q.length)) {
      for (const queue of queues) { const next = queue.shift(); if (next && rotating.length < size - strong.length) rotating.push(next); }
    }
    return [...strong, ...rotating];
  };
  const moves = due.filter(c => c.market?.unusual), news = due.filter(c => !c.market?.unusual);
  const batch = take(moves, Math.ceil(limit / 2));
  batch.push(...take(news, limit - batch.length));
  batch.push(...take(moves.filter(c => !batch.includes(c)), limit - batch.length));
  return batch.slice(0, limit);
}

type Dependencies = { sql?: Sql; now?: () => number; sources?: typeof loadAttentionCandidates; evaluate?: typeof evaluateTypeSafeTyped };
/** Authenticated scheduler only. One leased, metered Jev request for at most eight assets; no retry. */
export async function runAttentionAssessments(options: Dependencies = {}) {
  const config = eventConfig(), flag = env("ATTENTION_SCORING_ENABLED")?.trim();
  if (!config.ready || flag === "false" || flag !== undefined && flag !== "true") return { status: "disabled", evaluated: 0, reason: flag === "false" ? "operator_disabled" : config.reason ?? "invalid_attention_flag" };
  if (!options.sql && !hasDatabaseEnv()) return { status: "unavailable", evaluated: 0, reason: "storage_not_configured" };
  const sql = options.sql ?? db(), clock = options.now ?? Date.now, started = clock(), token = randomUUID();
  const lease = await sql.unsafe<Array<{ singleton: boolean }>>(`update public.attention_assessment_state
    set lease_token=$1,lease_until=to_timestamp($2)+interval '90 seconds',status='running',last_run_at=to_timestamp($2)
    where singleton and (lease_until is null or lease_until<to_timestamp($2)) returning singleton`, [token, started / 1000]);
  if (!lease.length) return { status: "leased", evaluated: 0 };
  let discoverySnapshot: ReturnType<typeof newsDiscoveries> | undefined;
  let sourceCoverage: object | undefined;
  const finish = async (status: string, coverage?: object, success = false) => {
    // Aggregate the bounded research log once per authorized worker run, never per public read.
    // This global rollup deliberately stays global on exact-asset/stock/crypto filtered feeds.
    const evaluation = success && coverage ? await readEmergingEvaluation(sql, clock()) : undefined;
    const availableCoverage = coverage ?? sourceCoverage;
    const payload = availableCoverage ? { ...availableCoverage, ...(discoverySnapshot ? { news_discoveries: discoverySnapshot } : {}), ...(evaluation ? { emerging_evaluation: { ...evaluation, scope: "all_assets", as_of: iso(clock()) } } : {}) } : undefined;
    await sql.unsafe(`update public.attention_assessment_state set status=$2,lease_token=null,lease_until=null,
      last_success_at=case when $4 then to_timestamp($5) else last_success_at end,coverage=coalesce($3::jsonb,coverage)
      where singleton and lease_token=$1`, [token, status, payload ? json(payload) : null, success, clock() / 1000]);
  };
  let reserved: AttentionCandidate[] = [];
  try {
    // Deterministic bounded maintenance only; missing migration fails before a paid call.
    await maintainEmergingOutcomes(sql, started);
    const { candidates: rawCandidates, coverage: sources } = await (options.sources ?? loadAttentionCandidates)(sql, started);
    const now = clock();
    discoverySnapshot = newsDiscoveries(rawCandidates, now);
    const candidates = rawCandidates.map(c => prepareAttentionCandidate(c, iso(now))).filter(c => c.market !== null || c.news.length > 0);
    sourceCoverage = { candidate_assets: candidates.length, evaluated_assets: 0, market_assets: sources.market_assets,
      news_assets: sources.news_assets, excluded_assets: 0, truncated: true, worker_status: "failed", worker_last_success_at: null, notes: sources.notes };
    const attempts = candidates.length ? await sql.unsafe<Attempt[]>(
      "select beat_id,input_hash,attempted_at,attempt_status,expires_at from public.attention_assessments where beat_id=any($1::text[])", [candidates.map(c => c.beat_id)]) : [];
    const batchLimit = Math.min(8, config.dailyQuestions === null ? 8 : Math.floor(config.dailyQuestions / 5));
    const due = selectAttentionBatch(candidates, attempts, now, Math.max(candidates.length, 1));
    let batch = selectAttentionBatch(candidates, attempts, now, batchLimit);
    // Pack once before reservation. Omitted tail candidates remain due, never negative/excluded findings.
    let packed: ReturnType<typeof buildAttentionInput> | undefined;
    while (batch.length) {
      try {
        const input = buildAttentionInput(batch, iso(now));
        if (config.dailyQuestions !== null && Object.keys(input.questions).length > config.dailyQuestions) { batch = batch.slice(0, -1); continue; }
        packed = input; break;
      } catch (error) {
        if (!(error instanceof Error) || error.message !== "Combined attention evidence exceeds the TypeSafe public JSON input bound") throw error;
        batch = batch.slice(0, -1);
      }
    }
    const incompleteAttempts = candidates.some(c => attempts.some(a => a.beat_id === c.beat_id && ["running", "failed"].includes(a.attempt_status) && !batch.includes(c)));
    const coverage = (evaluated: number, excluded = 0): AttentionAssessmentFeedResponse["coverage"] => ({ candidate_assets: candidates.length,
      evaluated_assets: evaluated, market_assets: sources.market_assets, news_assets: sources.news_assets, excluded_assets: excluded,
      truncated: sources.truncated || due.length > batch.length || incompleteAttempts, worker_status: "ready", worker_last_success_at: iso(clock()), notes: sources.notes });
    sourceCoverage = coverage(0);
    if (!batch.length) {
      if (due.length) { await finish("budget_exhausted"); return { status: "budget_exhausted", evaluated: 0 }; }
      await finish("ready", coverage(0), true); return { status: "ready", evaluated: 0, candidates: candidates.length };
    }
    // Only selected assets need prior full records for discovery continuity.
    const priorRecords = await sql.unsafe<Array<{ beat_id: string; record: unknown }>>(
      "select beat_id,record from public.attention_assessments where beat_id=any($1::text[])", [batch.map(c => c.beat_id)]);
    const input = packed!;
    if (!Object.keys(input.questions).length) { await finish("ready", coverage(0), true); return { status: "ready", evaluated: 0 }; }
    input.model = config.model;
    // The daily event budget is shared: never bypass the operator's existing cap.
    // Preserve the separately scheduled attention lane: sharing the event worker's rolling
    // 60-second watermark can starve every odd-minute run behind its every-minute reservation.
    // Attention retains its existing lease, one request/run and two-minute cron cadence.
    const allowed = await sql.begin(async tx => {
      await tx.unsafe("set local statement_timeout='5s'");
      const owned = await tx.unsafe<Array<{ singleton: boolean }>>("select singleton from public.attention_assessment_state where singleton and lease_token=$1 and lease_until>now() for update", [token]);
      if (!owned.length) throw new Error("attention_lease_lost");
      await tx.unsafe("insert into public.event_flow_budget(day) values((now() at time zone 'UTC')::date) on conflict do nothing");
      const budget = await tx.unsafe<Array<{ day: string }>>(`update public.event_flow_budget set questions_reserved=questions_reserved+$1,requests_reserved=requests_reserved+1,
        usd_reserved=usd_reserved+$2 where day=(now() at time zone 'UTC')::date
        and ($3::integer is null or questions_reserved+$1<=$3) and ($4::numeric is null or usd_reserved+$2<=$4) returning day`,
      [Object.keys(input.questions).length, config.requestUsd ?? 0, config.dailyQuestions, config.dailyUsd]);
      if (!budget.length) return false;
      for (const candidate of batch) await tx.unsafe(`insert into public.attention_assessments(beat_id,asset,input_hash,attempted_at,attempt_status)
        values($1,$2,$3,to_timestamp($4),'running') on conflict(beat_id) do update set input_hash=excluded.input_hash,attempted_at=excluded.attempted_at,attempt_status='running'`,
      [candidate.beat_id, candidate.asset, candidateFingerprint(candidate), now / 1000]);
      return true;
    });
    if (!allowed) { await finish("budget_exhausted"); return { status: "budget_exhausted", evaluated: 0 }; }
    reserved = batch;
    const result = await (options.evaluate ?? evaluateTypeSafeTyped)(input, fetch, { scope: "events", group_id: `attention:${token}`, asset_ids: batch.map(c => c.beat_id) });
    const assessedAt = clock();
    const previous = new Map(priorRecords.map(a => [a.beat_id, AttentionAssessmentSchema.safeParse(a.record ? decode(a.record) : null)]));
    const assessments = batch.map((candidate, index) => {
      const record = composeAttentionAssessment(candidate, result, index, iso(assessedAt));
      const prior = previous.get(candidate.beat_id);
      return record ? trackAttentionDiscovery(record, prior?.success ? prior.data : null) : null;
    });
    await sql.begin(async tx => {
      const owned = await tx.unsafe<Array<{ singleton: boolean }>>("select singleton from public.attention_assessment_state where singleton and lease_token=$1 and lease_until>now() for update", [token]);
      if (!owned.length) throw new Error("attention_lease_lost");
      await writeEmergingJournal(tx as unknown as Sql, batch.map((candidate, index) => ({ candidate, assessment: assessments[index] ?? null,
        emerging: assessments[index]?.emerging ?? composeEmergingEvent(candidate, result, index, assessedAt), request_hash: result.request_hash })), assessedAt);
      for (const [index, candidate] of batch.entries()) {
        const record = assessments[index];
        await tx.unsafe(`update public.attention_assessments set attempt_status=$3,evaluated_at=to_timestamp($4),expires_at=$5,attention_score=$6,record=$7::jsonb
          where beat_id=$1 and input_hash=$2`, [candidate.beat_id, candidateFingerprint(candidate), record ? "succeeded" : "excluded", assessedAt / 1000,
          record?.expires_at ?? null, record?.attention_score ?? null, record ? json(record) : null]);
      }
    });
    const assessed = assessments.filter((a): a is AttentionAssessment => a !== null);
    await finish("ready", coverage(assessed.length, batch.length - assessed.length), true);
    return { status: "ready", candidates: candidates.length, evaluated: assessed.length, excluded: batch.length - assessed.length, notes: sources.notes };
  } catch (error) {
    // Failed/ambiguous attempts stay durably blocked for this fingerprint. No paid retry on next tick.
    if (reserved.length) await sql.unsafe("update public.attention_assessments set attempt_status='failed' where beat_id=any($1::text[]) and attempt_status='running'", [reserved.map(c => c.beat_id)]).catch(() => {});
    await finish("failed").catch(() => {});
    const reason = error instanceof NewsError && /^typesafe_[a-z_]+$/.test(error.code) ? error.code
      : error instanceof Error && error.message === "attention_lease_lost" ? "attention_lease_lost" : "attention_storage_or_input_failed";
    return { status: "failed", evaluated: 0, reason };
  }
}
