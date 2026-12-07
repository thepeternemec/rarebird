import { usefulReportSql } from "./useful-evidence-sql.js";
import { usefulEventFlow } from "./useful-evidence.js";
import { randomUUID, createHash } from "node:crypto";
import { SEED_BEATS, coalesceEventGroups, type AssetEngineResponse, type EventFlowResponse, EventFlowQuerySchema } from "@rarebird/contracts";
import { db, NewsError } from "./news.js";
import { evaluateTypeSafe } from "./typesafe.js";
import { readTypeSafeUsage } from "./typesafe-usage.js";
import { assetMarketContext } from "./asset-engine-data.js";
import { eventConfig, EVENT_LIMITS, eventQuestions, eventQuestionCount, eventScoringBatch, jobId, pairJob, candidateSimilarity, canAppendEvent,
  type EventJob, type Original, type EventConfig } from "./event-flow.js";

const iso = (v: unknown): string | null => v == null ? null : v instanceof Date ? v.toISOString() : new Date(String(v)).toISOString();
const original = (r: Record<string, any>): Original => ({ report_id: String(r.report_id), title: r.title, url: r.url, source: r.source,
  published_at: iso(r.published_at), first_seen_at: iso(r.first_seen_at)! });
const catalog = new Map(SEED_BEATS.map(a => [a.beat_id, a]));
type Sql = ReturnType<typeof db>;
type Transaction = import("postgres").TransactionSql;
const LIMITATIONS = [
  "Title-level TypeSafe semantic judgments are not verified facts, calibrated accuracy, causality or price forecasts. Null means unscored, never zero.",
  "Coverage counts describe this returned page, not the catalog. The worker imports a bounded latest-24-hour catch-up window in ingestion-ID order, plus at most 12 unsampled four-hour stock source rows, one per topic per run. Priority retrieval prefers financial-headline keywords and least-recently sampled topics; keywords are retrieval heuristics, not accepted identity or score gates. A persistent source-ID ledger records samples without advancing the catch-up cursor. Each scoring batch shares capacity between recent and oldest jobs; no full catalog coverage is promised.",
  "Only bounded same-topic/latest-day comparison candidates are considered. Uncompared reports are not proven distinct. Candidate retrieval heuristics are not probabilities.",
  "Materialized groups contain at most four reports. Reads reconcile exact repeated originals and complete-link same-event judgments across the returned page; no missing comparison is assumed positive. Source IDs and stored judgments are preserved; larger or uncompared developments can remain fragmented.",
  "Reports waiting for initial comparisons can be absent from the event list. Failed or interrupted paid requests are not retried automatically. Originals and completed judgments are immutable within the seven-day history window; expired evidence graphs and payloads are removed by authenticated cleanup.",
  "Pagination uses immutable event creation sequence, not update time. Refresh the first page to discover new groups; older group updates are not a change journal.",
  "No daily spending or question limit is imposed unless explicitly configured. Request-size, minute-rate, lease and idempotency safeguards remain. GET performs no inference or collection.",
  "Daily usage covers the latest seven UTC calendar days of Rarebird provider attempts since tracking began, not earlier calls or other applications. USD figures are measured-token estimates at stored published rates, not provider invoices. Failed, interrupted and unpriced requests may have unknown charges; reservations are not spending.",
];

export async function acquireEventLease(sql: Sql, token: string): Promise<boolean> {
  return sql.begin(async tx => {
    const rows = await tx`update event_flow_state set lease_token=${token}, lease_until=now()+interval '90 seconds',
      last_run_at=now(),status='running',reason=null where singleton and (lease_until is null or lease_until < now()) returning singleton`;
    if (!rows.length) return false;
    // A crash after reservation may already have incurred a charge: terminal, never retry.
    await tx`update event_flow_jobs set status='failed',error_code='interrupted_ambiguous_request'
      where status='running' and run_token is distinct from ${token}`;
    await tx`update event_flow_requests set status='interrupted' where status='reserved' and run_token<>${token}`;
    return true;
  });
}
async function assertLease(tx: Transaction, token: string) {
  await tx`set local statement_timeout='5s'`;
  const rows = await tx`select singleton from event_flow_state where singleton and lease_token=${token} and lease_until>now() for update`;
  if (!rows.length) throw new Error("event_lease_lost");
}

/** Atomic DB-backed daily spend/question allowance and cross-instance minute throttle.
 * Reserve BEFORE calling HTTP and never refund an ambiguous failure. */
export async function reserveEventSpend(sql: Sql, token: string, config: EventConfig, jobs: EventJob[], hash: string): Promise<boolean> {
  if (!config.ready || !jobs.length || jobs.length > EVENT_LIMITS.jobs) return false;
  const questions = eventQuestionCount(jobs);
  return sql.begin(async tx => {
    await assertLease(tx, token);
    const [clock] = await tx`select last_reserved_at is null or last_reserved_at<=now()-interval '60 seconds' as allowed from event_flow_state where singleton`;
    if (!clock?.allowed) return false;
    await tx`insert into event_flow_budget(day) values((now() at time zone 'UTC')::date) on conflict do nothing`;
    const rows = await tx`update event_flow_budget set questions_reserved=questions_reserved+${questions},
      requests_reserved=requests_reserved+1,usd_reserved=usd_reserved+${config.requestUsd ?? 0},last_reserved_at=now()
      where day=(now() at time zone 'UTC')::date
      and (${config.dailyQuestions}::integer is null or questions_reserved+${questions}<=${config.dailyQuestions})
      and (${config.dailyUsd}::numeric is null or usd_reserved+${config.requestUsd ?? 0}<=${config.dailyUsd})
      and (last_reserved_at is null or last_reserved_at<=now()-interval '60 seconds') returning day`;
    if (!rows.length) return false;
    await tx`update event_flow_state set last_reserved_at=now() where singleton`;
    await tx`insert into event_flow_requests(run_token,model,request_hash,questions,usd_reserved)
      values(${token},${config.model},${hash},${questions},${config.requestUsd ?? 0})`;
    for (const job of jobs) {
      const claimed = await tx`update event_flow_jobs set status='running',run_token=${token} where job_id=${job.job_id} and status='pending' returning job_id`;
      if (!claimed.length) throw new Error("event_job_already_claimed");
    }
    return true;
  });
}

async function ingest(sql: Sql, token: string) {
  const deadline = Date.now() + 8_000;
  await sql.begin(async tx => {
    await assertLease(tx, token);
    const [state] = await tx`select source_cursor::text,priority_source_cursor::text from event_flow_state where singleton`;
    const [queue] = await tx`select count(*)::int as n from event_flow_jobs where status='pending'`;
    const [recentQueue] = await tx`select count(*)::int as n from event_flow_jobs j
      join event_flow_reports l on l.report_id=j.left_report_id left join event_flow_reports r on r.report_id=j.right_report_id
      where j.status='pending' and greatest(l.published_at,r.published_at)>=now()-interval '4 hours'
      and greatest(l.published_at,r.published_at)<=now()`;
    // A separate bounded sampling lane prevents a historical backlog from hiding all current evidence.
    // Financial keywords only rank retrieval candidates; paid identity/relevance gates remain unchanged.
    // The ledger, not a skip-to-maximum watermark, tracks each actually processed source row.
    // Limit outstanding recent jobs too, including pairs, so new arrivals cannot grow an unbounded queue.
    // Both asset classes share the bounded lane with a reserved half each, so crypto
    // headlines (which rarely use equity vocabulary) cannot lose every slot to equities.
    const equityIds = SEED_BEATS.filter(a => (a.asset ?? "equity") === "equity").map(a => a.beat_id);
    const cryptoIds = SEED_BEATS.filter(a => a.asset === "crypto").map(a => a.beat_id);
    const financialTitle = String.raw`\m(earnings?|revenues?|profits?|guidance|outlook|mergers?|acquisitions?|acquires?|buybacks?|repurchases?|dividends?|shares?|stocks?|SEC|FDA|clinical|trials?|approvals?|regulatory|filings?|IPO|quarterly|fiscal|forecasts?|upgrades?|downgrades?|layoffs?|bankruptcy|litigation|lawsuits?|settlements?|debt|bonds?|cash[ -]flow|margins?|sales|contracts?|investments?|investors?)\M`;
    const laneShare = Math.ceil(EVENT_LIMITS.priorityIngest / 2);
    const priorityFor = async (ids: string[]) => tx`with candidates as (
      select a.id::text,a.beat_id,a.title,a.url,a.source,a.provider_uri,a.published_at,a.first_indexed_at,
        a.title ~* ${financialTitle} as financial_specific
      from news_articles a
      where a.id>${state!.source_cursor}::bigint
        and a.beat_id=any(${tx.array(ids)}::text[]) and a.published_at>=now()-interval '4 hours' and a.published_at<=now()
        and not exists(select 1 from event_flow_priority_sources s where s.source_news_id=a.id)
        and not exists(select 1 from event_flow_reports r where r.source_news_id=a.id)
      ), per_beat as (
        select distinct on (c.beat_id) c.* from candidates c
        order by c.beat_id,c.financial_specific desc,c.published_at desc,c.first_indexed_at desc,c.id::bigint desc
      )
      select p.* from per_beat p
      left join lateral (
        select max(s.captured_at) as last_sampled_at from event_flow_priority_sources s where s.beat_id=p.beat_id
      ) sampled on true
      order by p.financial_specific desc,sampled.last_sampled_at asc nulls first,
        p.published_at desc,p.first_indexed_at desc,p.id::bigint desc,p.beat_id
      limit ${laneShare}`;
    const priority = recentQueue!.n >= EVENT_LIMITS.priorityQueue ? []
      : [...await priorityFor(equityIds), ...await priorityFor(cryptoIds)];
    // Historical ingestion still waits for the old queue to drain; priority samples do not discard any old job.
    const rows = queue!.n > 0 ? [] : await tx`select id::text,beat_id,title,url,source,provider_uri,published_at,first_indexed_at from news_articles
      where id>${state!.source_cursor}::bigint and published_at>=now()-interval '24 hours' and published_at<=now()
      order by id limit ${EVENT_LIMITS.ingest}`;
    let lastProcessed: string | null = null, priorityProcessed: string | null = null;
    for (const { row, lane } of [...priority.map(row => ({ row, lane: "priority" })), ...rows.map(row => ({ row, lane: "catchup" }))]) {
      if (Date.now() > deadline) break;
      if (lane === "catchup") lastProcessed = row.id;
      else {
        // Record even rejected metadata in the same transaction, so invalid copies cannot stall sampling.
        await tx`insert into event_flow_priority_sources(source_news_id,beat_id)
          values(${row.id}::bigint,${row.beat_id}) on conflict do nothing`;
        if (priorityProcessed === null || BigInt(row.id) > BigInt(priorityProcessed)) priorityProcessed = row.id;
      }
      if (!catalog.has(row.beat_id) || !row.title || row.title.length > 1200 || row.url.length > 2048 || row.source.length > 200 || !/^https?:\/\//i.test(row.url)) continue;
      // One publisher record can arrive under several topics or RSS URLs. Reuse
      // its original and score each topic independently rather than creating a
      // separate event and repeated pair jobs for every feed copy.
      const repeats = await tx`select report_id from event_flow_reports where title=${row.title} and source=${row.source}
        and published_at between ${row.published_at}::timestamptz-interval '24 hours' and ${row.published_at}::timestamptz+interval '24 hours'
        and (url=${row.url} or published_at between ${row.published_at}::timestamptz-interval '5 minutes' and ${row.published_at}::timestamptz+interval '5 minutes')
        order by source_news_id limit 1`;
      const reportId = repeats[0]?.report_id ?? `r_${row.id}`;
      await tx`insert into event_flow_reports(report_id,source_news_id,title,url,source,provider_uri,published_at,first_seen_at)
        values(${reportId},${row.id}::bigint,${row.title},${row.url},${row.source},${row.provider_uri},${row.published_at},${row.first_indexed_at}) on conflict do nothing`;
      // Cross-feed exact-source retrieval hints enable independently scored multi-topic mappings.
      const topics = await tx`select distinct beat_id from news_articles where url=${row.url} and title=${row.title}
        and published_at>=now()-interval '24 hours' order by beat_id limit 3`;
      const beats = [...new Set([row.beat_id, ...topics.map(t => t.beat_id)])].filter(id => catalog.has(id)).slice(0, 3);
      for (const beat of beats) await tx`insert into event_flow_jobs(job_id,kind,left_report_id,beat_id)
        values(${jobId("mapping", reportId, beat)},'mapping',${reportId},${beat}) on conflict do nothing`;
      // Small deterministic candidate pool, including members of events from previous batches.
      const candidates = await tx`select distinct r.* from event_flow_reports r join event_flow_jobs j on j.left_report_id=r.report_id
        where j.kind='mapping' and j.beat_id=${row.beat_id} and r.report_id<>${reportId}
        and (select count(*) from event_flow_jobs p where p.kind='pair' and (p.left_report_id=r.report_id or p.right_report_id=r.report_id)) < 12
        and r.published_at between ${row.published_at}::timestamptz-interval '24 hours' and ${row.published_at}::timestamptz+interval '24 hours'
        order by r.source_news_id desc limit ${EVENT_LIMITS.pairCandidates}`;
      const left = original({ ...row, report_id: reportId, first_seen_at: row.first_indexed_at });
      const ranked = candidates.map(r => ({ r: original(r), similarity: candidateSimilarity(left, original(r)) }))
        .filter(r => r.similarity >= 0.3).sort((a, b) => b.similarity-a.similarity || a.r.report_id.localeCompare(b.r.report_id)).slice(0, 3);
      for (const candidate of ranked) {
        const job = pairJob(reportId, candidate.r.report_id);
        await tx`insert into event_flow_jobs(job_id,kind,left_report_id,right_report_id)
          values(${job.job_id},'pair',${job.left_report_id},${job.right_report_id}) on conflict do nothing`;
      }
    }
    if (lastProcessed) await tx`update event_flow_state set source_cursor=${lastProcessed}::bigint where singleton`;
    // Legacy observability only; this watermark no longer filters priority candidates.
    if (priorityProcessed) await tx`update event_flow_state set priority_source_cursor=greatest(priority_source_cursor,${priorityProcessed}::bigint) where singleton`;
  });
}

async function materialize(sql: Sql, token: string) {
  const deadline = Date.now() + 8_000;
  await sql.begin(async tx => {
    await assertLease(tx, token);
    const reports = await tx`select r.* from event_flow_reports r where not exists(select 1 from event_flow_members m where m.report_id=r.report_id)
      and not exists(select 1 from event_flow_jobs j where (j.left_report_id=r.report_id or j.right_report_id=r.report_id) and j.status in ('pending','running'))
      order by r.source_news_id limit ${EVENT_LIMITS.ingest}`;
    for (const report of reports) {
      if (Date.now() > deadline) break;
      const pairs = await tx`select job_id,p1,left_report_id,right_report_id from event_flow_jobs where kind='pair' and status='scored'
        and (left_report_id=${report.report_id} or right_report_id=${report.report_id})`;
      const scores = new Map<string, number>(pairs.map(p => [p.job_id, p.p1]));
      const others = pairs.filter(p => p.p1 >= 0.9).map(p => p.left_report_id === report.report_id ? p.right_report_id : p.left_report_id);
      const candidates = others.length ? await tx`select distinct e.event_id,e.sequence from event_flow_events e join event_flow_members m on m.event_id=e.event_id
        where m.report_id in ${tx(others)} order by e.sequence limit 3` : [];
      let chosen: string | null = null;
      for (const event of candidates) {
        const members = await tx`select report_id from event_flow_members where event_id=${event.event_id}`;
        if (canAppendEvent(report.report_id, members.map(m => m.report_id), scores)) { chosen = event.event_id; break; }
      }
      if (chosen) {
        await tx`insert into event_flow_members(report_id,event_id) values(${report.report_id},${chosen})`;
        await tx`update event_flow_events set version=version+1,updated_at=now() where event_id=${chosen}`;
      } else {
        const eventId = `ev_${report.report_id}`;
        await tx`insert into event_flow_events(event_id,anchor_report_id) values(${eventId},${report.report_id})`;
        await tx`insert into event_flow_members(report_id,event_id) values(${report.report_id},${eventId})`;
      }
    }
  });
}

export async function runEventScoring(overrides: { sql?: Sql; evaluate?: typeof evaluateTypeSafe; market?: typeof assetMarketContext; config?: EventConfig } = {}) {
  const config = overrides.config ?? eventConfig();
  if (!config.ready) return { status: "disabled", reason: config.reason, scored: 0 };
  const sql = overrides.sql ?? db();
  const startedAt = Date.now();
  const token = randomUUID();
  if (!await acquireEventLease(sql, token)) return { status: "running", reason: "lease_held", scored: 0 };
  let status = "idle", reason: string | null = null, scored = 0;
  try {
    await ingest(sql, token);
    const [recent, oldest] = await Promise.all([
      sql<EventJob[]>`select j.job_id,j.kind,j.left_report_id,j.right_report_id,j.beat_id from event_flow_jobs j
        join event_flow_reports l on l.report_id=j.left_report_id left join event_flow_reports r on r.report_id=j.right_report_id
        where j.status='pending' and greatest(l.published_at,r.published_at)>=now()-interval '4 hours'
        and greatest(l.published_at,r.published_at)<=now()
        order by case when j.kind='mapping' then 0 else 1 end,greatest(l.published_at,r.published_at) desc,j.created_at,j.job_id
        limit ${EVENT_LIMITS.priorityJobs}`,
      sql<EventJob[]>`select job_id,kind,left_report_id,right_report_id,beat_id from event_flow_jobs
        where status='pending' order by created_at,job_id limit ${EVENT_LIMITS.jobs}`,
    ]);
    // Fresh evidence gets at most half a full batch; the rest drains the oldest queue.
    // Explicit small daily caps or payload trimming below can reduce that allocation.
    // Same one-request/minute and <=100-question adapter bound, with no retry of completed/failed work.
    let jobs = eventScoringBatch(recent, oldest);
    // Respect a smaller explicit daily cap instead of making an oversized reservation forever.
    while (jobs.length && config.dailyQuestions !== null && eventQuestionCount(jobs) > config.dailyQuestions) jobs.pop();
    if (jobs.length) {
      const ids = [...new Set(jobs.flatMap(j => [j.left_report_id, ...(j.right_report_id ? [j.right_report_id] : [])]))];
      const rows = await sql`select * from event_flow_reports where report_id in ${sql(ids)}`;
      const originals = new Map(rows.map(r => [String(r.report_id), original(r)]));
      const markets = new Map<string, AssetEngineResponse["market"]>();
      // At most three external market lookups; the rest are explicitly unavailable context.
      const beats = [...new Set(jobs.map(j => j.beat_id).filter((id): id is string => id !== null))];
      await Promise.all(beats.slice(0, 3).map(async id => {
        try { markets.set(id, await (overrides.market ?? assetMarketContext)(catalog.get(id)!, Date.now())); }
        catch { /* Missing context does not manufacture a price. */ }
      }));
      let input;
      // Payload size is an additional hard bound (no title truncation or loss of originals).
      while (jobs.length) {
        try { input = eventQuestions(jobs, originals, markets, config.model); break; }
        catch (error) { if ((error as Error).message !== "event_request_too_large") throw error; jobs = jobs.slice(0, -1); }
      }
      if (!input) throw new Error("event_request_too_large");
      if (Date.now() - startedAt > 25_000) throw new Error("event_time_budget_exhausted");
      const hash = createHash("sha256").update(JSON.stringify(input)).digest("hex");
      if (!await reserveEventSpend(sql, token, config, jobs, hash)) {
        const hasCap = config.dailyQuestions !== null || config.dailyUsd !== null;
        status = hasCap ? "budget_exhausted" : "idle";
        reason = hasCap ? "daily_cap_or_shared_minute_rate_limit" : "shared_minute_rate_limit";
      } else {
        const batchIds = [...new Set(jobs.flatMap(job => [job.left_report_id, ...(job.right_report_id ? [job.right_report_id] : [])]))];
        const topicRows = await sql`select distinct beat_id from event_flow_jobs where kind='mapping' and left_report_id in ${sql(batchIds)}`;
        const result = await (overrides.evaluate ?? evaluateTypeSafe)(input, undefined, { scope: "events", group_id: token, asset_ids: topicRows.map(row => row.beat_id) });
        await sql.begin(async tx => {
          await assertLease(tx, token);
          for (const [index, job] of jobs.entries()) {
            const market = job.beat_id ? markets.get(job.beat_id) ?? null : null;
            const novelty = job.kind === "mapping" ? result.answers[`q${index}_3`]!.noul : null;
            const materiality = job.kind === "mapping" ? result.answers[`q${index}_4`]!.noul : null;
            await tx`update event_flow_jobs set status='scored',p1=${result.answers[`q${index}_1`]!.noul},p2=${result.answers[`q${index}_2`]!.noul},
              novelty_probability=${novelty},materiality_probability=${materiality},
              positive_development_probability=${job.kind === "mapping" ? result.answers[`q${index}_5`]!.noul : null},
              negative_development_probability=${job.kind === "mapping" ? result.answers[`q${index}_6`]!.noul : null},
              model=${result.model},request_hash=${result.request_hash},request_id=${result.request_id},scored_at=now(),market=${market ? tx.json(market) : null}
              where job_id=${job.job_id} and run_token=${token} and status='running'`;
          }
          await tx`update event_flow_requests set status='completed',completed_at=now(),input_tokens=${result.usage.input_tokens},output_tokens=${result.usage.output_tokens} where run_token=${token}`;
          const changed = jobs.flatMap(j => [j.left_report_id, ...(j.right_report_id ? [j.right_report_id] : [])]);
          await tx`update event_flow_events set version=version+1,updated_at=now() where event_id in
            (select event_id from event_flow_members where report_id = any(${tx.array(changed)}::text[]))`;
        });
        scored = jobs.length;
      }
    }
    await materialize(sql, token);
    if (status === "idle" && reason === null) await sql`update event_flow_state set last_success_at=now() where singleton and lease_token=${token} and lease_until>now()`;
  } catch (error) {
    status = "failed"; reason = error instanceof NewsError ? error.code : "event_processing_failed";
    await sql`update event_flow_jobs set status='failed',error_code=${reason} where run_token=${token} and status='running'`;
    await sql`update event_flow_requests set status='failed',completed_at=now() where run_token=${token} and status='reserved'`;
    // Preserve failed originals visibly on a later successful materialization run.
  } finally {
    await sql`update event_flow_state set status=${status},reason=${reason},lease_token=null,lease_until=null where singleton and lease_token=${token}`;
  }
  return { status, reason, scored };
}

export async function readEventFlow(raw: unknown, sqlOverride?: Sql, usefulOnly = false): Promise<EventFlowResponse> {
  const parsed = EventFlowQuerySchema.safeParse(raw);
  if (!parsed.success) throw new NewsError("invalid_request", "Use an exact beat_id, limit 1–50 and a positive before cursor.", 400);
  const query = parsed.data;
  if (query.beat_id && !catalog.has(query.beat_id)) throw new NewsError("unknown_asset", "Unknown catalog topic.", 404);
  const config = eventConfig();
  const response: EventFlowResponse = { status: config.ready ? "pending" : "not_configured", generated_at: new Date().toISOString(), events: [],
    coverage: { events_returned: 0, reports_returned: 0, scored_mappings: 0, pending_mappings: 0, failed_mappings: 0, scope: "persisted_bounded_candidates", latest_source_at: null },
    processing: { enabled: config.ready, status: config.ready ? "idle" : "disabled", last_run_at: null,last_success_at: null, model: config.ready ? config.model : null,
      method: "typesafe_semantic_probabilities",daily_question_cap: config.dailyQuestions, daily_usd_cap: config.dailyUsd, questions_reserved_today: null,reason: config.reason },
    pagination: { limit: query.limit,has_more: false,next_before: null },limitations: [...LIMITATIONS] };
  try {
    const sql = sqlOverride ?? db();
    const [states, budgets, rows, queues, usage] = await Promise.all([
      sql`select *,lease_until>now() as active from event_flow_state where singleton`,
      sql`select questions_reserved from event_flow_budget where day=(now() at time zone 'UTC')::date`,
      sql`select e.*,e.sequence::text as cursor,r.title from event_flow_events e join event_flow_reports r on r.report_id=e.anchor_report_id
        where e.sequence<${query.before ?? "9223372036854775807"}::bigint
        and (${query.beat_id ?? null}::text is null or exists(select 1 from event_flow_members m join event_flow_jobs j on j.left_report_id=m.report_id
          where m.event_id=e.event_id and j.kind='mapping' and j.beat_id=${query.beat_id ?? null}))
        and (${usefulOnly}=false or exists(select 1 from event_flow_members um
          join event_flow_reports ur on ur.report_id=um.report_id
          where um.event_id=e.event_id and ${usefulReportSql(sql, "ur", query.beat_id)}))
        order by e.sequence desc limit ${query.limit + 1}`,
      sql`select (select count(*)::int from event_flow_jobs where status in ('pending','running')) as jobs,
        (select count(*)::int from event_flow_reports r where not exists(select 1 from event_flow_members m where m.report_id=r.report_id)) as reports`,
      usefulOnly ? Promise.resolve(undefined) : readTypeSafeUsage(sql),
    ]);
    response.usage = usage;
    const state = states[0];
    if (state) Object.assign(response.processing, { last_run_at: iso(state.last_run_at),last_success_at: iso(state.last_success_at),
      status: !config.ready ? "disabled" : state.active ? "running" : state.status === "running" ? "failed" : state.status,
      reason: config.reason ?? (state.status === "running" && !state.active ? "expired_worker_lease" : state.reason) });
    response.processing.questions_reserved_today = budgets[0]?.questions_reserved ?? 0;
    Object.assign(response.coverage, { queued_reports: queues[0]?.reports ?? 0, queued_jobs: queues[0]?.jobs ?? 0, source_cursor: state ? String(state.source_cursor) : null });
    response.pagination.has_more = rows.length > query.limit;
    const page = rows.slice(0, query.limit);
    response.pagination.next_before = response.pagination.has_more ? page.at(-1)!.cursor : null;
    if (!page.length) return usefulOnly ? usefulEventFlow(response, query.beat_id) : response;
    const ids = page.map(e => e.event_id);
    const reports = await sql`select r.*,m.event_id from event_flow_reports r join event_flow_members m on m.report_id=r.report_id where m.event_id in ${sql(ids)}
      and (${usefulOnly}=false or ${usefulReportSql(sql, "r", query.beat_id)}) order by r.source_news_id`;
    const reportIds = reports.map(r => r.report_id);
    const jobs = reportIds.length ? await sql`select * from event_flow_jobs where left_report_id in ${sql(reportIds)} or right_report_id in ${sql(reportIds)}` : [];
    const provenance = (j: Record<string, any>) => ({ model: j.model ?? null,request_hash: j.request_hash ?? null,scored_at: iso(j.scored_at) });
    for (const event of page) {
      const members = reports.filter(r => r.event_id === event.event_id);
      const memberIds = new Set(members.map(r => r.report_id));
      const eventJobs = jobs.filter(j => memberIds.has(j.left_report_id) || memberIds.has(j.right_report_id));
      const latest = Math.max(...members.map(r => r.published_at ? Date.parse(iso(r.published_at)!) : 0));
      const status = Date.now()-latest > 86400_000 ? "stale" : eventJobs.some(j => j.status === "failed") ? "failed"
        : eventJobs.some(j => j.status !== "scored") ? "pending" : "scored";
      response.events.push({ event_id: event.event_id,version: event.version,title: event.title,first_recorded_at: iso(event.first_recorded_at)!,updated_at: iso(event.updated_at)!,status,
        reports: members.map(r => ({ ...original(r), topics: jobs.filter(j => j.kind === "mapping" && j.left_report_id === r.report_id).map(j => {
          const asset = catalog.get(j.beat_id)!;
          return { beat_id: j.beat_id,label: asset?.label ?? j.beat_id,ticker: asset?.ticker ?? "",asset: asset?.asset ?? "equity",
            identity_probability: j.p1 ?? null,relevance_probability: j.p2 ?? null,novelty_probability: j.novelty_probability ?? null,materiality_probability: j.materiality_probability ?? null,positive_development_probability: j.positive_development_probability ?? null,negative_development_probability: j.negative_development_probability ?? null,status: j.status === "running" ? "pending" : j.status,...provenance(j),market: j.market ?? null };
        }) })),
        relationships: eventJobs.filter(j => j.kind === "pair").map(j => ({ left_report_id: j.left_report_id,right_report_id: j.right_report_id,
          same_event_probability: j.p1 ?? null,duplicate_probability: j.p2 ?? null,status: j.status === "running" ? "pending" : j.status,...provenance(j) })),
      });
    }
    response.events = coalesceEventGroups(response.events);
    const mappings = response.events.flatMap(e => e.reports.flatMap(r => r.topics));
    const times = response.events.flatMap(e => e.reports.map(r => r.published_at)).filter((v): v is string => v !== null).sort();
    response.coverage = { ...response.coverage, events_returned: response.events.length,reports_returned: reports.length,scored_mappings: mappings.filter(m => m.status === "scored").length,
      pending_mappings: mappings.filter(m => m.status === "pending").length,failed_mappings: mappings.filter(m => m.status === "failed").length,
      scope: "persisted_bounded_candidates",latest_source_at: times.at(-1) ?? null };
    response.status = !config.ready ? "not_configured" : response.events.some(e => e.status !== "scored") || (response.coverage.queued_jobs ?? 0) > 0 ? "partial" : "ready";
    return usefulOnly ? usefulEventFlow(response, query.beat_id) : response;
  } catch {
    const unavailable: EventFlowResponse = { ...response,status: "unavailable",processing: { ...response.processing,status: "failed",reason: "event_storage_unavailable" } };
    return usefulOnly ? usefulEventFlow(unavailable, query.beat_id) : unavailable;
  }
}
