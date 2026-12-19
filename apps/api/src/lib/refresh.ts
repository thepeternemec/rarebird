import { createHash } from "node:crypto";
import { SEED_BEATS, type AttentionCandidate, type AttentionMarketObservation } from "@rarebird/contracts";
import { MemoryRepository } from "./blob-memory.js";
import { iso, pruneMemory, RETENTION_MS, REFRESH_MS, MAX_SNAPSHOT_BYTES, useful, type Memory, type Quote, type Report } from "./memory.js";
import { collectProviders, type Collection } from "./providers.js";
import { eventQuestions, jobId, pairJob, candidateSimilarity, type EventJob } from "./event-flow.js";
import { TYPESAFE_MODEL, evaluateTypeSafeTyped, type TypeSafeTypedInput, type TypeSafeTypedResult } from "./typesafe.js";
import { buildAttentionInput, candidateFingerprint, composeAttentionAssessment, prepareAttentionCandidate, rankAttentionAssessments } from "./attention-assessment.js";
import { developmentFor, developmentRank, mappingPriority } from "./attention-news-discovery.js";
import { trackAttentionDiscovery } from "./attention-discovery.js";
import type { TypeSafeUsageLedger } from "./typesafe-usage.js";
import { collectHyperliquid, HYPERLIQUID_MAX_BYTES, type HyperliquidMemory } from "./hyperliquid.js";

const assets = new Map(SEED_BEATS.map(b => [b.beat_id, b]));
const titleKey = (s: string) => s.normalize("NFKC").toLowerCase().replace(/\s+/gu, " ").trim();
const digest = (s: string) => createHash("sha256").update(s).digest("hex");
export type BatchConfig = { scoring: boolean; questionCap: number; callCap: number; lowUsage?: boolean; hyperliquid?: boolean };
export type Evaluate = (input: TypeSafeTypedInput, ledger: TypeSafeUsageLedger) => Promise<TypeSafeTypedResult>;

function benchmarks(memory: Memory) {
  const quotes = Object.values(memory.quotes);
  return { alpaca: quotes.find(q => q.symbol === "SPY" && q.provider === "alpaca"),
    coingecko: quotes.find(q => q.provider_id === "bitcoin") };
}

/** Price returns are percentages throughout, never basis points. Sparse snapshots cannot establish a statistical baseline. */
export function marketObservation(memory: Memory, q: Quote | undefined, now: number, references = benchmarks(memory)): AttentionMarketObservation | null {
  if (!q || Date.parse(q.observed_at) > now || now - Date.parse(q.observed_at) > REFRESH_MS + 120_000) return null;
  const end = Date.parse(q.observed_at), samples = memory.samples[q.beat_id] ?? [];
  const anchor = [...samples].reverse().find(([at]) => at <= end - REFRESH_MS && at >= end - 20 * 60_000);
  const change = anchor ? (q.price / anchor[1] - 1) * 100 : q.provider === "coingecko" ? q.change_1h_percent : null;
  if (change === null) return null;
  const start = anchor ? anchor[0] : end - 3600_000;
  const benchmark = references[q.provider];
  const aligned = benchmark && Date.parse(benchmark.observed_at) >= end - 120_000 && Date.parse(benchmark.observed_at) <= end + 120_000;
  const benchmarkAnchor = aligned ? [...(memory.samples[benchmark!.beat_id] ?? [])].reverse().find(([at]) => Math.abs(at - start) <= 120_000) : undefined;
  const benchmarkChange = benchmark && aligned ? benchmarkAnchor ? (benchmark.price / benchmarkAnchor[1] - 1) * 100 : !anchor ? benchmark.change_1h_percent : null : null;
  const relative = benchmarkChange === null || benchmarkChange === undefined ? null : change - benchmarkChange;
  const unusual = Math.abs(change) >= 1 || Math.abs(change) >= .5 && relative !== null && Math.abs(relative) >= .75;
  return { id: `m_${digest(JSON.stringify([q.beat_id, start, end, q.price])).slice(0, 24)}`, observed_at: q.observed_at,
    window_start: iso(start), window_end: q.observed_at, known_at: q.collected_at, expires_at: iso(end + 12 * 60_000),
    source: q.provider === "alpaca" ? `Alpaca ${q.feed}` : "CoinGecko", source_url: q.source_url,
    scope: `${Math.round((end - start) / 60_000)}-minute snapshot return; ${q.provider === "alpaca" && q.feed === "iex" ? "IEX only" : "provider reference data"}; bounded coverage`,
    direction: change > 0 ? "up" : change < 0 ? "down" : "flat", return_percent: change, relative_return_percent: relative,
    residual_z: null, relative_volume: null, volatility_ratio: null, spread_bps: q.bid && q.ask ? (q.ask - q.bid) / ((q.ask + q.bid) / 2) * 10000 : null,
    context_24h_return_percent: q.change_horizon === "24h" ? q.change_percent : null, acceleration_percent: null,
    unusual, detector: "bounded_snapshot_move_v1", baseline_status: "insufficient",
    reasons: ["Threshold watch: absolute return ≥1%, or ≥0.5% with ≥0.75 percentage-point benchmark divergence.", "No minute-bar baseline, historical z-score or calibrated future-price probability."] };
}
function distinctReports(memory: Memory, reports: Report[]): Report[] {
  const copies = new Set<string>();
  return reports.sort((a, b) => Date.parse(a.published_at) - Date.parse(b.published_at) || a.id.localeCompare(b.id))
    .filter(r => {
      const key = titleKey(r.title);
      if (copies.has(key) || memory.comparisons.some(p => p.duplicate >= .90 && p.right === r.id && reports.some(other => other.id === p.left && Date.parse(other.published_at) <= Date.parse(r.published_at)))) return false;
      copies.add(key); return true;
    });
}
export function attentionCandidates(memory: Memory, now: number): AttentionCandidate[] {
  // Build once per snapshot instead of scanning thousands of quotes and the
  // entire report list for every asset on every attention read.
  const references = benchmarks(memory), byAsset = new Map<string, Report[]>();
  for (const report of memory.reports) for (const [id, score] of Object.entries(report.scores)) {
    if (!useful(score)) continue;
    const reports = byAsset.get(id) ?? [];
    reports.push(report);
    byAsset.set(id, reports);
  }
  const ids = new Set([...Object.keys(memory.quotes), ...byAsset.keys()]);
  return [...ids].flatMap(id => {
    const asset = assets.get(id); if (!asset || asset.asset && !["equity", "crypto"].includes(asset.asset)) return [];
    const market = marketObservation(memory, memory.quotes[id], now, references);
    const news = distinctReports(memory, byAsset.get(id) ?? []).slice(-6).reverse().map(r => {
      const j = r.scores[id]!;
      return { report_id: r.id, title: r.title, url: r.url, source: r.source, published_at: r.published_at, known_at: r.first_seen_at,
        identity: j.identity, relevance: j.relevance, novelty: j.novelty, materiality: j.materiality, cluster_reports: 1, model: j.model, request_hash: j.request_hash, scored_at: j.scored_at };
    });
    if (!market?.unusual && !news.length) return [];
    return [prepareAttentionCandidate({ beat_id: id, ticker: asset.ticker, label: asset.label, asset: asset.asset === "crypto" ? "crypto" : "equity",
      market, news, news_coverage: "Rolling 12-hour publisher and rotating-topic batch; partial headline coverage. No full article verification." }, iso(now))];
  });
}
function mergeCollection(previous: Memory, collection: Collection, now: number): Memory {
  const memory = pruneMemory(previous, now), byReport = new Map(memory.reports.map(r => [r.id, r]));
  for (const row of collection.reports) {
    const existing = byReport.get(row.id);
    byReport.set(row.id, existing ? { ...existing, candidates: [...new Set([...existing.candidates, ...row.candidates])].slice(0, 4) } : row);
  }
  // Keep the newest evidence within a strict size bound. A bounded scan is disclosed, never described as exhaustive.
  memory.reports = [...byReport.values()].sort((a, b) => Date.parse(b.published_at) - Date.parse(a.published_at) || a.id.localeCompare(b.id)).slice(0, 500);
  for (const quote of collection.quotes) {
    const old = memory.quotes[quote.beat_id];
    if (old && Date.parse(old.observed_at) > Date.parse(quote.observed_at)) continue;
    memory.quotes[quote.beat_id] = quote;
    if (now - Date.parse(quote.observed_at) < 70 * 60_000) {
      const rows = new Map((memory.samples[quote.beat_id] ?? []).map(([at, price]) => [at, price]));
      rows.set(Date.parse(quote.observed_at), quote.price);
      memory.samples[quote.beat_id] = [...rows].filter(([at]) => at > now - 70 * 60_000 && at <= now).sort(([a], [b]) => a - b).slice(-8);
    }
  }
  memory.coverage = { stock_quotes: collection.quotes.filter(q => q.provider === "alpaca").length,
    crypto_quotes: collection.quotes.filter(q => q.provider === "coingecko").length, news_sources: collection.news_sources,
    news_requests: collection.stats?.news_requests, reports_truncated: byReport.size > memory.reports.length,
    notes: collection.notes.slice(0, 15), scoring: "partial" };
  return pruneMemory(memory, now);
}
// A title is scored once per asset. An exact cross-publisher copy must
// neither consume a second slot nor leave the worker permanently partial.
function pendingMappings(memory: Memory, beatId?: string, asset?: "crypto" | "equity") {
  const pending = new Map<string, { report: Report; id: string }>();
  const scored = new Set<string>();
  for (const report of memory.reports) {
    const title = titleKey(report.title);
    for (const id of report.candidates) {
      if ((beatId && id !== beatId) || (asset && (assets.get(id)?.asset ?? "equity") !== asset)) continue;
      const key = id + ":" + title;
      if (report.scores[id]) {
        scored.add(key);
        pending.delete(key);
      } else if (!scored.has(key) && !pending.has(key)) pending.set(key, { report, id });
    }
  }
  return pending;
}

export function pendingMappingCount(memory: Memory, beatId?: string, asset?: "crypto" | "equity") {
  return pendingMappings(memory, beatId, asset).size;
}

function mappingQueue(memory: Memory, attempted: Set<string>, now: number, lowUsage = false): EventJob[] {
  const ranked = [...pendingMappings(memory).values()].map(({ report, id }) => ({
    id, report, priority: mappingPriority(id, report.title, report.published_at, now),
  })).sort((a, b) => b.priority - a.priority || Date.parse(b.report.published_at) - Date.parse(a.report.published_at));
  const queues = new Map<string, EventJob[]>();
  for (const { id, report } of ranked) {
    const key = jobId("mapping", report.id, id);
    if (attempted.has(key)) continue;
    const jobs = queues.get(id) ?? [];
    jobs.push({ job_id: key, kind: "mapping", left_report_id: report.id, right_report_id: null, beat_id: id });
    queues.set(id, jobs);
  }
  // Serve each distinct asset once per round. Within the eight-job low-use
  // budget, lend an unused class slot only after reserving four for each.
  const limit = lowUsage ? 4 : 12;
  const rounds = (kind: string) => {
    const selected = [...queues].filter(([id]) => (assets.get(id)?.asset ?? "equity") === kind);
    const jobs: EventJob[] = [];
    for (let i = 0; jobs.length < (lowUsage ? 8 : limit); i++) {
      const round = selected.flatMap(([, queue]) => queue[i] ?? []);
      if (!round.length) break;
      jobs.push(...round);
    }
    return jobs;
  };
  const stocks = rounds("equity"), crypto = rounds("crypto");
  const stockSlots = lowUsage ? Math.max(limit, 8 - crypto.length) : limit;
  const cryptoSlots = lowUsage ? Math.max(limit, 8 - stocks.length) : limit;
  return [...stocks.slice(0, stockSlots), ...crypto.slice(0, cryptoSlots)];
}
function pairQueue(memory: Memory, attempted: Set<string>, limit: number): EventJob[] {
  const result: EventJob[] = [];
  for (const report of memory.reports) {
    const peers = memory.reports.filter(other => other.id !== report.id && Date.parse(other.published_at) <= Date.parse(report.published_at)
      && Math.abs(Date.parse(other.published_at) - Date.parse(report.published_at)) < RETENTION_MS
      && report.candidates.some(id => other.candidates.includes(id) && (!report.scores[id] || useful(report.scores[id])) && (!other.scores[id] || useful(other.scores[id])))
      && candidateSimilarity(original(report), original(other)) >= .2);
    for (const other of peers.sort((a, b) => candidateSimilarity(original(report), original(b)) - candidateSimilarity(original(report), original(a))).slice(0, 1)) {
      const job = pairJob(other.id, report.id);
      if (!attempted.has(job.job_id) && !memory.comparisons.some(p => [p.left, p.right].includes(report.id) && [p.left, p.right].includes(other.id)) && !result.some(j => j.job_id === job.job_id)) result.push(job);
      if (result.length >= limit) return result;
    }
  }
  return result;
}
const original = (r: Report) => ({ report_id: r.id, title: r.title, url: r.url, source: r.source, published_at: r.published_at, first_seen_at: r.first_seen_at });
export async function refreshMemory(repo: MemoryRepository, config: BatchConfig, dependencies: {
  collect?: typeof collectProviders; evaluate?: Evaluate; collectHyperliquid?: (previous: HyperliquidMemory | undefined, now: number) => Promise<HyperliquidMemory>;
} = {}) {
  const lease = await repo.acquire(); if (!lease) return { status: "skipped", reason: "Already attempted this interval or another batch owns the lease." };
  await repo.repairPublicPointer();
  const start = repo.clock(), previous = await repo.workingRead();
  const collection = await (dependencies.collect ?? collectProviders)(previous, start);
  const memory = mergeCollection(previous, collection, repo.clock());
  let hyperliquidResult: { status: string; [key: string]: unknown } = { status: "disabled" };
  if (config.hyperliquid) {
    if (repo.clock() - start > 100_000) hyperliquidResult = { status: "skipped", reason: "time_budget" };
    // A refresh replaces the previous book. Diagnostic traces are optional at publication.
    else if (Buffer.byteLength(JSON.stringify({ ...memory, traces: [], hyperliquid: null })) + HYPERLIQUID_MAX_BYTES > MAX_SNAPSHOT_BYTES) hyperliquidResult = { status: "skipped", reason: "snapshot_space" };
    else {
      const prior = memory.hyperliquid;
      try {
        const block = await (dependencies.collectHyperliquid ?? ((before, now) => collectHyperliquid({ previous: before, now, dependencies: { clock: repo.clock } })))(prior, repo.clock());
        memory.hyperliquid = block;
        hyperliquidResult = { status: block.status, ...block.stats };
      } catch {
        if (prior) memory.hyperliquid = prior;
        hyperliquidResult = { status: "failed" };
        memory.coverage.notes = [...memory.coverage.notes.slice(0, 19), "Hyperliquid collection failed without replacing existing coverage; no immediate retry."];
      }
    }
  } else delete memory.hyperliquid;
  const attempted = new Set((await repo.control()).value.attempts.flatMap(a => a.jobs));
  const evaluate = dependencies.evaluate ?? ((input, ledger) => evaluateTypeSafeTyped(input, fetch, { scope: "events", ledger }));
  let questions = 0, calls = 0;
  const judge = async (input: TypeSafeTypedInput, keys: string[]) => {
    const count = Object.keys(input.questions).length;
    if (questions + count > 240 || calls >= (config.lowUsage ? 2 : 3) || repo.clock() - start > 140_000) throw new Error("batch_budget_exhausted");
    const ledger: TypeSafeUsageLedger = {
      start: async attempt => { await lease.reserve(attempt.request!.request_hash, attempt.attempt_id, count, config.questionCap, config.callCap, keys); keys.forEach(k => attempted.add(k)); },
      complete: async (id, completion) => lease.complete(id, completion.status === "succeeded" ? "succeeded" : "failed"),
    };
    questions += count; calls++;
    const output = await evaluate(input, ledger);
    memory.traces = [...memory.traces, { input, output, at: iso(repo.clock()) }].slice(-8);
    return output;
  };
  let failed = false;
  if (config.scoring) {
    // One small mapping/comparison request leaves the second request for combined attention.
    const queue = [...mappingQueue(memory, attempted, repo.clock(), config.lowUsage),
      ...pairQueue(memory, attempted, config.lowUsage ? 2 : 8)];
    const batches: EventJob[][] = [];
    for (const job of queue) {
      let batch = batches.at(-1);
      if (!batch || batch.length >= 24 || batch.reduce((n, j) => n + (j.kind === "mapping" ? 6 : 2), 0) + (job.kind === "mapping" ? 6 : 2) > 96) { batch = []; batches.push(batch); }
      batch.push(job);
    }
    for (const batch of batches) {
      try {
        const input = eventQuestions(batch, new Map(memory.reports.map(r => [r.id, original(r)])), new Map(), TYPESAFE_MODEL);
        (input.state as any).recent_coverage = batch.filter(j => j.kind === "mapping").map(j => ({ beat_id: j.beat_id, reports: memory.reports.filter(r => r.id !== j.left_report_id && useful(r.scores[j.beat_id!]) && Date.parse(r.published_at) <= Date.parse(memory.reports.find(r => r.id === j.left_report_id)!.published_at)).slice(0, 4).map(original) }));
        const output = await judge(input, batch.map(j => j.job_id));
        batch.forEach((job, i) => {
          const value = (n: number) => { const a = output.answers[`q${i}_${n}`]; if (!a || a.type !== "noul") throw new Error("invalid_judgment"); return a.noul; };
          if (job.kind === "mapping") {
            const report = memory.reports.find(r => r.id === job.left_report_id)!;
            report.scores[job.beat_id!] = { identity: value(1), relevance: value(2), novelty: value(3), materiality: value(4), favorable: value(5), adverse: value(6), model: output.model, request_hash: output.request_hash, scored_at: iso(repo.clock()), sequence: ++memory.sequence };
          } else {
            const members = [job.left_report_id, job.right_report_id!].map(id => memory.reports.find(r => r.id === id)!).sort((a, b) => Date.parse(a.published_at) - Date.parse(b.published_at) || a.id.localeCompare(b.id));
            memory.comparisons.push({ left: members[0]!.id, right: members[1]!.id, same_event: value(1), duplicate: value(2), model: output.model, request_hash: output.request_hash, scored_at: iso(repo.clock()) });
          }
        });
        memory.comparisons = memory.comparisons.slice(-160);
      } catch { failed = true; memory.coverage.notes.push("Some mappings or comparisons were not completed; reserved or ambiguous requests are not retried automatically."); }
    }
    const now = repo.clock(), candidates = attentionCandidates(memory, now);
    // Spend the existing six slots on new developments first. Price-only watches still fill open slots.
    const priority = (c: AttentionCandidate) => Math.max(c.market?.unusual ? Math.min(20, Math.abs(c.market.return_percent ?? 0) * 2) : 0,
      ...c.news.map(n => developmentRank({ development: developmentFor(c, n, now, memory) })
        || n.novelty * n.materiality * 100 * 2 ** (-(now - Date.parse(n.published_at)) / 3600_000)));
    const selected = ["equity", "crypto"].flatMap(kind => candidates.filter(c => c.asset === kind)
      .filter(c => !attempted.has(`attention:${candidateFingerprint(c)}`))
      .map(candidate => ({ candidate, priority: priority(candidate) }))
      .sort((a, b) => b.priority - a.priority || a.candidate.beat_id.localeCompare(b.candidate.beat_id))
      .slice(0, 3).map(row => row.candidate));
    if (selected.length) try {
      const input = buildAttentionInput(selected, iso(now)), output = await judge(input, selected.map(c => `attention:${candidateFingerprint(c)}`));
      for (let i = 0; i < selected.length; i++) {
        const assessment = composeAttentionAssessment(selected[i]!, output, i, iso(repo.clock()));
        if (!assessment) continue;
        const old = memory.assessments.find(a => a.beat_id === assessment.beat_id);
        memory.assessments = memory.assessments.filter(a => a.beat_id !== assessment.beat_id);
        memory.assessments.push(trackAttentionDiscovery(assessment, old ?? null));
      }
      memory.assessments = rankAttentionAssessments(memory.assessments, now).slice(0, 64);
    } catch { failed = true; memory.coverage.notes.push("Combined assessments are partial; original saved findings keep their original expiry."); }
    memory.coverage.scoring = failed || pendingMappingCount(memory) > 0 ? "partial" : "ready";
  } else memory.coverage.scoring = "disabled";
  memory.generated_at = iso(repo.clock());
  memory.coverage.notes = memory.coverage.notes.slice(0, 20);
  const published = await lease.publish(memory);
  return { status: "published", generated_at: published.generated_at, reports: published.reports.length, quotes: Object.keys(published.quotes).length,
    assessments: published.assessments.filter(a => Date.parse(a.expires_at) > repo.clock()).length, model_calls: calls, questions,
    scoring: published.coverage.scoring, news_sources: collection.news_sources, news_collection: collection.stats ?? null, hyperliquid: hyperliquidResult };
}

export async function runRefresh() {
  // Deployment never starts collection by accident. Preview environments cannot spend production model/provider budgets.
  if (process.env.RAREBIRD_PIPELINE_ENABLED !== "true" || process.env.VERCEL_ENV !== "production") return { status: "disabled" };
  const integer = (name: string, fallback: number, max: number) => { const value = Number(process.env[name] ?? fallback); if (!Number.isSafeInteger(value) || value < 1 || value > max) throw new Error("invalid_pipeline_budget"); return value; };
  return refreshMemory(new MemoryRepository(), { lowUsage: process.env.RAREBIRD_LOW_USAGE === "true",
    scoring: process.env.RAREBIRD_SCORING_ENABLED === "true" && !!process.env.TYPESAFE_API_KEY,
    questionCap: integer("RAREBIRD_DAILY_QUESTION_CAP", 30000, 50000), callCap: integer("RAREBIRD_DAILY_MODEL_CALL_CAP", 480, 480),
    hyperliquid: process.env.RAREBIRD_HYPERLIQUID_ENABLED === "true" });
}
