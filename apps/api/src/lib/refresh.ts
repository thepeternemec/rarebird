import { createHash } from "node:crypto";
import { SEED_BEATS, type AttentionCandidate, type AttentionMarketObservation, type Beat } from "@rarebird/contracts";
import { collectPolymarketPairs, PolymarketPairsSchema, POLYMARKET_PAIR_BYTES } from "./polymarket-pairs.js";
import { collectKalshi, KALSHI_MAX_BYTES, kalshiEnabled, KalshiSnapshotSchema, pruneKalshi } from "./kalshi.js";
import { newsWindow, type NewsWindow } from "./news-window.js";
import { screenReports, headlineKey } from "./news-screen.js";
import { acceptsSocial, agentReachEnabled, distinctSocial, readAgentReach } from "./agent-reach.js";
import { MemoryRepository } from "./blob-memory.js";
import { iso, pruneMemory, REFRESH_MS, MAX_SNAPSHOT_BYTES, useful, type Memory, type Quote, type Report } from "./memory.js";
import { collectProviders, type Collection } from "./providers.js";
import { eventQuestions, jobId, pairJob, candidateSimilarity, type EventJob } from "./event-flow.js";
import { TYPESAFE_MODEL, evaluateTypeSafeTyped, type TypeSafeTypedInput, type TypeSafeTypedResult } from "./typesafe.js";
import { buildAttentionInput, candidateFingerprint, composeAttentionAssessment, MAX_ATTENTION_NEWS, prepareAttentionCandidate, rankAttentionAssessments } from "./attention-assessment.js";
import { developmentFor, developmentRank, mappingPriority } from "./attention-news-discovery.js";
import { trackAttentionDiscovery } from "./attention-discovery.js";
import type { TypeSafeUsageLedger } from "./typesafe-usage.js";
import { collectHyperliquid, HYPERLIQUID_MAX_BYTES, type HyperliquidMemory } from "./hyperliquid.js";

const assets = new Map(SEED_BEATS.map(b => [b.beat_id, b]));
const titleKey = (s: string) => s.normalize("NFKC").toLowerCase().replace(/\s+/gu, " ").trim();
const digest = (s: string) => createHash("sha256").update(s).digest("hex");
export type BatchConfig = { scoring: boolean; questionCap: number; callCap: number; lowUsage?: boolean; agentReach?: boolean; hyperliquid?: boolean; minuteCandles?: boolean; polymarket?: boolean; kalshi?: boolean };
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
      const key = headlineKey(r);
      if (copies.has(key) || memory.comparisons.some(p => p.duplicate >= .90 && p.right === r.id && reports.some(other => other.id === p.left && Date.parse(other.published_at) <= Date.parse(r.published_at)))) return false;
      copies.add(key); return true;
    });
}
export function attentionCandidates(memory: Memory, now: number,
  observe?: (asset: Beat, quote: Quote, market: AttentionMarketObservation | null, benchmark: Quote | undefined, hasNews: boolean) => void): AttentionCandidate[] {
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
    const quote = memory.quotes[id], market = marketObservation(memory, quote, now, references);
    // The workspace can rank these same measurements before Jev's eligibility cutoff.
    if (quote) observe?.(asset, quote, market, references[quote.provider], byAsset.has(id));
    // Reserve room for active measurements before taking the six reports.
    // prepareAttentionCandidate restores chronological order for the model.
    const reports = distinctReports(memory, byAsset.get(id) ?? []).reverse();
    if (reports.length > MAX_ATTENTION_NEWS) {
      const tier = (r: Report) => {
        const score = r.scores[id]!;
        if (r.moved_assets?.includes(id) || score.novelty < .7 || score.materiality < .55
          || now - Date.parse(r.published_at) >= 3600_000) return 0;
        if (Date.parse(r.pairings?.[id]?.valid_until ?? "") > now) return 3;
        if (Date.parse(r.price_watches?.[id]?.valid_until ?? r.sample_watches?.[id]?.valid_until ?? "") > now) return 2;
        return 1;
      };
      reports.sort((a, b) => tier(b) - tier(a));
    }
    const news = reports.slice(0, MAX_ATTENTION_NEWS).map(r => {
      const j = r.scores[id]!;
      return { report_id: r.id, title: r.title, url: r.url, source: r.source, published_at: r.published_at, known_at: r.first_seen_at,
        identity: j.identity, relevance: j.relevance, novelty: j.novelty, materiality: j.materiality, cluster_reports: 1, model: j.model, request_hash: j.request_hash, scored_at: j.scored_at };
    });
    if (!market?.unusual && !news.length) return [];
    return [prepareAttentionCandidate({ beat_id: id, ticker: asset.ticker, label: asset.label, asset: asset.asset === "crypto" ? "crypto" : "equity",
      market, news, news_coverage: "Rolling 12-hour publisher and rotating-topic batch; partial headline coverage. No full article verification." }, iso(now))];
  });
}
function mergeCollection(previous: Memory, collection: Collection, now: number, attempted: Set<string>, freshOnly = false): Memory {
  const memory = pruneMemory(previous, now), byReport = new Map(memory.reports.map(r => [r.id, r]));
  for (const row of collection.reports) {
    const existing = byReport.get(row.id);
    byReport.set(row.id, existing ? { ...existing, candidates: [...new Set([...existing.candidates, ...row.candidates])].slice(0, 4) } : row);
  }
  // Keep the newest evidence within a strict size bound. A bounded scan is disclosed, never described as exhaustive.
  const screen = screenReports([...byReport.values()], memory.comparisons, attempted, now, freshOnly);
  memory.reports = screen.reports.slice(0, 500);
  // A pair expires on a missed run. Rebuild only from the current batch.
  for (const report of memory.reports) {
    delete report.pairings;
    delete report.price_watches;
    delete report.sample_watches;
    delete report.reserved_assets;
  }
  for (const quote of collection.quotes) {
    const old = memory.quotes[quote.beat_id];
    if (old && Date.parse(old.observed_at) > Date.parse(quote.observed_at)) continue;
    // Never splice a different instrument, feed or kind of price into the
    // same measured path. A new series first needs its own baseline.
    if (!old || old.provider !== quote.provider || old.feed !== quote.feed || old.provider_id !== quote.provider_id
      || old.kind !== quote.kind || old.symbol !== quote.symbol) delete memory.samples[quote.beat_id];
    memory.quotes[quote.beat_id] = quote;
    if (now - Date.parse(quote.observed_at) < 70 * 60_000) {
      const rows = new Map((memory.samples[quote.beat_id] ?? []).map(([at, price]) => [at, price]));
      rows.set(Date.parse(quote.observed_at), quote.price);
      memory.samples[quote.beat_id] = [...rows].filter(([at]) => at > now - 70 * 60_000 && at <= now).sort(([a], [b]) => a - b).slice(-8);
    }
  }
  memory.coverage = { stock_quotes: collection.quotes.filter(q => q.provider === "alpaca").length,
    crypto_quotes: collection.quotes.filter(q => q.provider === "coingecko").length, news_sources: collection.news_sources,
    news_requests: collection.stats?.news_requests, reports_truncated: screen.reports.length > memory.reports.length,
    notes: collection.notes.slice(0, 15), scoring: "partial" };
  if (screen.duplicates || screen.irrelevant || screen.older) {
    memory.coverage.notes.push(`Of ${screen.candidates} unscored matches checked this run, Rarebird skipped ${screen.duplicates} copies, ${screen.irrelevant} weak matches or recaps and ${screen.older} older matches before AI scoring.`);
  }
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

export function mappingCounts(memory: Memory, beatId?: string, asset?: "crypto" | "equity") {
  const pending = pendingMappings(memory, beatId, asset);
  let reserved = 0;
  for (const { report, id } of pending.values()) if (report.reserved_assets?.includes(id)) reserved++;
  return { pending: pending.size, reserved };
}

// Evaluate after collecting this run's books. A moved asset must leave both
// inference paths, even if a different asset on the same report is eligible.
function screenMoves(memory: Memory, reaction: NewsWindow, now: number) {
  let moved = 0;
  memory.reports = memory.reports.flatMap(report => {
    const seen = new Set(report.moved_assets);
    const candidates = report.candidates.filter(id => {
      if (now - Date.parse(report.published_at) >= 3600_000) return !!report.scores[id];
      if (!seen.has(id) && reaction(id, report.published_at) !== "moved") return true;
      if (report.scores[id]) {
        seen.add(id);
        return true;
      }
      moved++;
      return false;
    });
    return candidates.length ? [{ ...report, candidates, ...(seen.size ? { moved_assets: [...seen] } : {}) }] : [];
  });
  const coverage = reaction.minuteCoverage();
  if (coverage) memory.coverage.notes.push(coverage);
  if (moved) memory.coverage.notes.push(`Skipped ${moved} ${moved === 1 ? "match" : "matches"} after a price swing of at least 0.5% or an odds swing of at least 2 percentage points.`);
}

const socialKey = (report: Report, beatId: string) => jobId("social-headline", headlineKey(report), beatId);

function mappingQueue(memory: Memory, attempted: Set<string>, now: number, reaction?: NewsWindow): EventJob[] {
  const lowUsage = !!reaction;
  const ranked = [...pendingMappings(memory).values()].map(({ report, id }) => {
    const state = reaction?.(id, report.published_at);
    // Keep paired evidence first. A catalyst just published may have no
    // post-report quote yet. Give it a turn before older single-feed stories.
    const firstInterval = lowUsage && now - Date.parse(report.published_at) < REFRESH_MS;
    const measured = !!(reaction?.priceWatch(id, report.published_at) || reaction?.sampleWatch(id, report.published_at));
    const priority = mappingPriority(id, report.title, report.published_at, now);
    const tier = state === "paired" ? 3 : firstInterval && priority === 3 ? 2 : measured ? 1 : 0;
    return { id, report, priority, tier };
  }).sort((a, b) => b.tier - a.tier || b.priority - a.priority
    || Date.parse(b.report.published_at) - Date.parse(a.report.published_at));
  // Within a freshness band, give each asset one turn before a second
  // story about the same asset. Reserve equal shares for stocks and crypto,
  // then fill unused low-usage slots before considering older reports.
  const limit = lowUsage ? 4 : 12;
  const selected: EventJob[] = [];
  let socialSlots = 2;
  const used = { equity: 0, crypto: 0 };
  for (const fresh of [true, false]) {
    const turns = new Map<string, number>();
    const round = ranked.flatMap(({ id, report, priority }) => {
      if (!priority || (priority > 1) !== fresh) return [];
      const job_id = jobId("mapping", report.id, id);
      if (attempted.has(job_id) || (report.social && attempted.has(socialKey(report, id)))) return [];
      const turn = turns.get(id) ?? 0;
      turns.set(id, turn + 1);
      const kind = assets.get(id)?.asset === "crypto" ? "crypto" as const : "equity" as const;
      const job: EventJob = { job_id, kind: "mapping", left_report_id: report.id, right_report_id: null, beat_id: id };
      return [{ turn, kind, job, social: !!report.social }];
    }).sort((a, b) => a.turn - b.turn);
    for (const borrow of lowUsage ? [false, true] : [false]) {
      for (const row of round) {
        if (selected.length >= 2 * limit) return selected;
        if (borrow ? selected.includes(row.job) : used[row.kind] >= limit) continue;
        if (row.social && !socialSlots) continue;
        if (row.social) socialSlots--;
        selected.push(row.job);
        used[row.kind]++;
      }
    }
  }
  return selected;
}

// Compare a selected mapping only with a previous useful judgment or another
// selected mapping on the same asset. Never send the raw backlog as pair tasks.
function pairQueue(memory: Memory, mappings: EventJob[], attempted: Set<string>, limit: number): EventJob[] {
  if (!mappings.length) return [];
  const result: EventJob[] = [];
  const selected = new Map<string, Set<string>>();
  for (const job of mappings) {
    const ids = selected.get(job.beat_id!) ?? new Set<string>();
    ids.add(job.left_report_id);
    selected.set(job.beat_id!, ids);
  }
  const done = new Set(memory.comparisons.map(p => pairJob(p.left, p.right).job_id));
  const rows = new Map(memory.reports.map(r => [r.id, r]));
  for (const mapping of mappings) {
    const report = rows.get(mapping.left_report_id)!, id = mapping.beat_id!;
    const key = headlineKey(report);
    let best: EventJob | undefined, max = 0;
    for (const other of memory.reports) {
      if (other.id === report.id || !(useful(other.scores[id]) || selected.get(id)?.has(other.id))) continue;
      const similarity = candidateSimilarity(original(report), original(other));
      if (similarity < .2 || similarity <= max || headlineKey(other) === key) continue;
      const job = pairJob(other.id, report.id);
      if (attempted.has(job.job_id) || done.has(job.job_id)) continue;
      best = job;
      max = similarity;
    }
    if (best) { result.push(best); done.add(best.job_id); }
    if (result.length >= limit) break;
  }
  return result;
}
function standardAssessments(candidates: AttentionCandidate[], memory: Memory, attempted: Set<string>, now: number) {
  const priority = (c: AttentionCandidate) => Math.max(c.market?.unusual ? Math.min(20, Math.abs(c.market.return_percent ?? 0) * 2) : 0,
    ...c.news.map(n => developmentRank({ development: developmentFor(c, n, now, memory) })
      || n.novelty * n.materiality * 100 * 2 ** (-(now - Date.parse(n.published_at)) / 3600_000)));
  return ["equity", "crypto"].flatMap(kind => candidates.filter(c => c.asset === kind)
    .map(candidate => ({ candidate, keys: [`attention:${candidateFingerprint(candidate)}`] }))
    .filter(row => !attempted.has(row.keys[0]!))
    .map(row => ({ ...row, priority: priority(row.candidate) }))
    .sort((a, b) => b.priority - a.priority || a.candidate.beat_id.localeCompare(b.candidate.beat_id))
    .slice(0, 3));
}

// An assessment reservation follows the asset and story, not the next quote.
// Keep reporting independently available even when no assessment is purchased.
function developingAssessments(candidates: AttentionCandidate[], memory: Memory, reaction: NewsWindow, attempted: Set<string>, now: number) {
  const plans = candidates.flatMap(candidate => {
    const fresh = candidate.news.flatMap(item => {
      const key = jobId("attention-news", item.report_id, candidate.beat_id);
      if (attempted.has(key)) return [];
      const development = developmentFor(candidate, item, now, memory);
      if (!development || development.phase === "moving") return [];
      const state = reaction(candidate.beat_id, item.published_at);
      if (state === "moved") return [];
      const priority = developmentRank({ development });
      return [{ item, key, priority }];
    }).sort((a, b) => b.priority - a.priority).slice(0, 3);
    if (!fresh.length) return [];
    return [{ candidate: { ...candidate, news: fresh.map(row => row.item) },
      priority: fresh[0]!.priority, keys: fresh.map(row => row.key) }];
  });
  return ["equity", "crypto"].flatMap(kind => plans.filter(row => row.candidate.asset === kind)
    .sort((a, b) => b.priority - a.priority).slice(0, 3));
}

const original = (r: Report) => ({ ...(r.social && { social: r.social }), report_id: r.id, title: r.title, url: r.url, source: r.source, published_at: r.published_at, first_seen_at: r.first_seen_at });
export async function refreshMemory(repo: MemoryRepository, config: BatchConfig, dependencies: {
  collectKalshi?: typeof collectKalshi;
  collectPolymarket?: typeof collectPolymarketPairs;
  collect?: typeof collectProviders; evaluate?: Evaluate; collectHyperliquid?: (previous: HyperliquidMemory | undefined, now: number) => Promise<HyperliquidMemory>;
} = {}) {
  const lease = await repo.acquire(); if (!lease) return { status: "skipped", reason: "Already attempted this interval or another batch owns the lease." };
  await repo.repairPublicPointer();
  const start = repo.clock(), previous = await repo.workingRead();
  const [collection, social] = await Promise.all([
    (dependencies.collect ?? collectProviders)(previous, start),
    config.agentReach && config.scoring && config.lowUsage ? readAgentReach(repo.store, start) : undefined,
  ]);
  const socialStats = social && { status: social.status, candidates: social.reports.length, selected: 0, accepted: 0 };
  const attempted = new Set((await repo.control()).value.attempts.flatMap(a => a.jobs));
  const memory = mergeCollection(previous, collection, repo.clock(), attempted, config.lowUsage);
  // Only a new book can be paired. Never carry old quotes into a failed or disabled run.
  delete memory.kalshi;
  let hyperliquidResult: { status: string; [key: string]: unknown } = { status: "disabled" };
  if (config.hyperliquid) {
    if (repo.clock() - start > 100_000) hyperliquidResult = { status: "skipped", reason: "time_budget" };
    // A refresh replaces the previous book. Diagnostic traces are optional at publication.
    else if (Buffer.byteLength(JSON.stringify({ ...memory, traces: [], hyperliquid: null, polymarket: null })) + HYPERLIQUID_MAX_BYTES > MAX_SNAPSHOT_BYTES) hyperliquidResult = { status: "skipped", reason: "snapshot_space" };
    else {
      const prior = memory.hyperliquid;
      try {
        const block = await (dependencies.collectHyperliquid ?? ((before, now) => collectHyperliquid({ previous: before, now, minuteCandles: config.minuteCandles === true, dependencies: { clock: repo.clock } })))(prior, repo.clock());
        memory.hyperliquid = block;
        hyperliquidResult = { status: block.status, ...block.stats };
      } catch {
        if (prior) memory.hyperliquid = prior;
        hyperliquidResult = { status: "failed" };
        memory.coverage.notes = [...memory.coverage.notes.slice(0, 19), "Hyperliquid collection failed without replacing existing coverage; no immediate retry."];
      }
    }
  } else delete memory.hyperliquid;

  // Share the existing lease and snapshot. Book collection never runs on user reads.
  if (config.polymarket && config.lowUsage && config.scoring) {
    for (const t of memory.polymarket?.tracks ?? []) t.current = false;
    const space = Buffer.byteLength(JSON.stringify({ ...memory, traces: [], polymarket: null })) + POLYMARKET_PAIR_BYTES <= MAX_SNAPSHOT_BYTES;
    if (space && repo.clock() - start <= 110_000) {
      try {
        const block = await (dependencies.collectPolymarket ?? collectPolymarketPairs)(memory.polymarket, repo.clock);
        if (Buffer.byteLength(JSON.stringify(block)) > POLYMARKET_PAIR_BYTES) throw new Error("pairing_size_limit");
        memory.polymarket = PolymarketPairsSchema.parse(block);
      } catch {
        memory.coverage.notes.push("Polymarket books unavailable this run.");
      }
    } else memory.coverage.notes.push("Polymarket sampling skipped to keep this run within budget.");
  } else delete memory.polymarket;
  const evaluate = dependencies.evaluate ?? ((input, ledger) => evaluateTypeSafeTyped(input, fetch, { scope: "events", ledger }));
  let questions = 0, calls = 0;
  const judge = async (input: TypeSafeTypedInput, keys: string[], keepTrace = true) => {
    const count = Object.keys(input.questions).length;
    if (questions + count > 240 || calls >= (config.lowUsage ? 2 : 3) || repo.clock() - start > 140_000) throw new Error("batch_budget_exhausted");
    const ledger: TypeSafeUsageLedger = {
      start: async attempt => { await lease.reserve(attempt.request!.request_hash, attempt.attempt_id, count, config.questionCap, config.callCap, keys); keys.forEach(k => attempted.add(k)); },
      complete: async (id, completion) => lease.complete(id, completion.status === "succeeded" ? "succeeded" : "failed"),
    };
    questions += count; calls++;
    const output = await evaluate(input, ledger);
    if (keepTrace) memory.traces = [...memory.traces, { input, output, at: iso(repo.clock()) }].slice(-8);
    return output;
  };
  let failed = false;
  if (config.scoring) {
    // One small mapping/comparison request leaves the second request for combined attention.
    const checkTime = repo.clock();
    const reaction = config.lowUsage ? newsWindow(memory, checkTime, { batchStart: start, onCoverage: note => memory.coverage.notes.push(note) }) : undefined;
    // Only the scheduled worker sees the inbox. Unjudged posts never occupy
    // a published report slot, even if the scorer times out or has no budget.
    if (social?.reports.length) {
      const leads = distinctSocial(social.reports, [...previous.reports, ...collection.reports]);
      memory.reports.push(...screenReports(leads, [], attempted, checkTime, true).reports);
    }
    if (reaction) screenMoves(memory, reaction, checkTime);
    const mappings = mappingQueue(memory, attempted, checkTime, reaction);
    if (reaction && mappings.length) {
      const byId = new Map(memory.reports.map(r => [r.id, r]));
      const states = mappings.map(j => reaction(j.beat_id!, byId.get(j.left_report_id)!.published_at));
      const paired = states.filter(s => s === "paired").length;
      const prices = states.filter(s => s === "price_only").length;
      memory.coverage.notes.push(`New matches selected for AI · ${paired} with quiet price and odds · ${prices} with price only · ${states.length - prices - paired} without comparable samples.`);
    }
    const queue = [...mappings, ...pairQueue(memory, mappings, attempted, config.lowUsage ? 2 : 8)];
    const batches: EventJob[][] = [];
    for (const job of queue) {
      let batch = batches.at(-1);
      if (!batch || batch.length >= 24 || batch.reduce((n, j) => n + (j.kind === "mapping" ? 6 : 2), 0) + (job.kind === "mapping" ? 6 : 2) > 96) { batch = []; batches.push(batch); }
      batch.push(job);
    }
    for (const batch of batches) {
      try {
        const originals = new Map(memory.reports.map(r => [r.id, original(r)]));
        const input = eventQuestions(batch, originals, new Map(), TYPESAFE_MODEL);
        const recent_coverage = batch.filter(j => j.kind === "mapping").map(j => {
          const published = Date.parse(originals.get(j.left_report_id)!.published_at!);
          const related = memory.reports.filter(r => r.id !== j.left_report_id && useful(r.scores[j.beat_id!])
            && Date.parse(r.published_at) <= published);
          return { beat_id: j.beat_id, reports: distinctReports(memory, related).slice(-4).reverse().map(original) };
        });
        Object.assign(input.state, { recent_coverage });
        // A mixed request contains untrusted posts. Keep their judgments and
        // hashes if accepted, never the raw batch in public TypeSafe traces.
        const keys = batch.flatMap(j => {
          const report = memory.reports.find(r => r.id === j.left_report_id)!;
          if (!report.social || j.kind !== "mapping") return [j.job_id];
          if (socialStats) socialStats.selected++;
          return [j.job_id, socialKey(report, j.beat_id!)];
        });
        const output = await judge(input, keys, keys.length === batch.length);
        batch.forEach((job, i) => {
          const value = (n: number) => { const a = output.answers[`q${i}_${n}`]; if (!a || a.type !== "noul") throw new Error("invalid_judgment"); return a.noul; };
          if (job.kind === "mapping") {
            const report = memory.reports.find(r => r.id === job.left_report_id)!;
            const score = { identity: value(1), relevance: value(2), novelty: value(3), materiality: value(4), favorable: value(5), adverse: value(6), model: output.model, request_hash: output.request_hash, scored_at: iso(repo.clock()), sequence: memory.sequence + 1 };
            if (report.social && !acceptsSocial(score)) return;
            if (report.social && socialStats) socialStats.accepted++;
            report.scores[job.beat_id!] = score;
            memory.sequence++;
          } else {
            const members = [job.left_report_id, job.right_report_id!].map(id => memory.reports.find(r => r.id === id)!).sort((a, b) => Date.parse(a.published_at) - Date.parse(b.published_at) || a.id.localeCompare(b.id));
            memory.comparisons.push({ left: members[0]!.id, right: members[1]!.id, same_event: value(1), duplicate: value(2), model: output.model, request_hash: output.request_hash, scored_at: iso(repo.clock()) });
          }
        });
        memory.comparisons = memory.comparisons.slice(-160);
      } catch { failed = true; memory.coverage.notes.push("Some mappings or comparisons were not completed; reserved or ambiguous requests are not retried automatically."); }
    }
    if (socialStats) {
      memory.reports = memory.reports.flatMap(report => {
        if (!report.social) return [report];
        const candidates = report.candidates.filter(id => report.scores[id] && acceptsSocial(report.scores[id]!));
        return candidates.length ? [{ ...report, candidates }] : [];
      }).sort((a, b) => Date.parse(b.published_at) - Date.parse(a.published_at));
      if (memory.reports.length > 500) {
        memory.coverage.reports_truncated = true;
        memory.reports.length = 500;
      }
      const kept = new Set(memory.reports.map(r => r.id));
      memory.comparisons = memory.comparisons.filter(p => kept.has(p.left) && kept.has(p.right));
      const { status, selected, accepted } = socialStats;
      memory.coverage.notes.unshift(status === "current"
        ? `Agent Reach · ${selected} X matches selected this run, ${accepted} passed TypeSafe AI. Posts are unverified.`
        : `Agent Reach · X inbox ${status}. No new X posts checked this run.`);
    }
    // A report may have been scored seconds after publication. Recheck its
    // measurements on subsequent runs independently of the model ledger.
    if (reaction) for (const report of memory.reports) {
      if (checkTime - Date.parse(report.published_at) >= 3600_000) continue;
      for (const [beat, score] of Object.entries(report.scores)) {
        if (!useful(score) || score.novelty < .70 || score.materiality < .55 || report.moved_assets?.includes(beat)) continue;
        const pairing = reaction.pairing(beat, report.published_at);
        if (pairing) (report.pairings ??= {})[beat] = pairing;
        else {
          const watch = reaction.priceWatch(beat, report.published_at);
          if (watch) (report.price_watches ??= {})[beat] = watch;
          else {
            const sample = reaction.sampleWatch(beat, report.published_at);
            if (sample) (report.sample_watches ??= {})[beat] = sample;
          }
        }
      }
    }
    const now = repo.clock(), candidates = attentionCandidates(memory, now);
    const planned = reaction ? developingAssessments(candidates, memory, reaction, attempted, now)
      : standardAssessments(candidates, memory, attempted, now);
    const selected = planned.map(row => row.candidate);
    if (selected.length) try {
      const input = buildAttentionInput(selected, iso(now)), output = await judge(input, planned.flatMap(row => row.keys));
      for (let i = 0; i < selected.length; i++) {
        const assessment = composeAttentionAssessment(selected[i]!, output, i, iso(repo.clock()));
        if (!assessment) continue;
        const old = memory.assessments.find(a => a.beat_id === assessment.beat_id);
        memory.assessments = memory.assessments.filter(a => a.beat_id !== assessment.beat_id);
        memory.assessments.push(trackAttentionDiscovery(assessment, old ?? null));
      }
      memory.assessments = rankAttentionAssessments(memory.assessments, now).slice(0, 64);
    } catch { failed = true; memory.coverage.notes.push("Combined assessments are partial; original saved findings keep their original expiry."); }
    memory.coverage.evaluation_failed = failed;
    memory.coverage.scoring = failed || pendingMappings(memory).size > 0 ? "partial" : "ready";
  } else memory.coverage.scoring = "disabled";
  // A reservation with no saved score can reflect an ambiguous timeout.
  // Keep the gap visible without promising a retry or spending again.
  for (const report of memory.reports) {
    const reserved = report.candidates.filter(id => !report.scores[id] && attempted.has(jobId("mapping", report.id, id)));
    if (reserved.length) report.reserved_assets = reserved;
  }
  memory.coverage.notes = memory.coverage.notes.slice(0, 20);
  // acquire() already committed the interval, even if a request times out. Use that
  // reservation for one capped, free batch after the existing scoring work finishes.
  let kalshiResult: { status: string; markets?: number; crypto?: number; reason?: string } = { status: "disabled" };
  if (config.kalshi && config.lowUsage && (dependencies.collectKalshi || kalshiEnabled())) {
    if (repo.clock() - start > 140_000) kalshiResult = { status: "skipped", reason: "time_budget" };
    else if (Buffer.byteLength(JSON.stringify({ ...memory, generated_at: iso(repo.clock()), kalshi: null })) + KALSHI_MAX_BYTES > MAX_SNAPSHOT_BYTES) kalshiResult = { status: "skipped", reason: "snapshot_space" };
    else {
      try {
        const block = await (dependencies.collectKalshi ?? collectKalshi)(repo.clock, fetch, config.polymarket === true);
        if (Buffer.byteLength(JSON.stringify(block)) > KALSHI_MAX_BYTES) throw new Error("kalshi_size_limit");
        const fresh = pruneKalshi(KalshiSnapshotSchema.parse(block), repo.clock());
        if (fresh) memory.kalshi = fresh;
        kalshiResult = fresh ? { status: fresh.status, markets: fresh.markets.length,
          ...(fresh.crypto ? { crypto: fresh.crypto.length } : {}) } : { status: "unavailable" };
      } catch {
        kalshiResult = { status: "failed" };
      }
    }
  }
  memory.generated_at = iso(repo.clock());
  const published = await lease.publish(memory);
  if (memory.kalshi && !published.kalshi) kalshiResult = { status: "skipped", reason: "not_retained" };
  return { status: "published", generated_at: published.generated_at, reports: published.reports.length, quotes: Object.keys(published.quotes).length,
    assessments: published.assessments.filter(a => Date.parse(a.expires_at) > repo.clock()).length, model_calls: calls, questions,
    agent_reach: socialStats, scoring: published.coverage.scoring, news_sources: collection.news_sources, news_collection: collection.stats ?? null, hyperliquid: hyperliquidResult, kalshi: kalshiResult };
}

export async function runRefresh(options: { polymarketPairs?: boolean; minuteCandles?: boolean; kalshi?: boolean } = {}) {
  // Deployment never starts collection by accident. Preview environments cannot spend production model/provider budgets.
  if (process.env.RAREBIRD_PIPELINE_ENABLED !== "true" || process.env.VERCEL_ENV !== "production") return { status: "disabled" };
  const integer = (name: string, fallback: number, max: number) => { const value = Number(process.env[name] ?? fallback); if (!Number.isSafeInteger(value) || value < 1 || value > max) throw new Error("invalid_pipeline_budget"); return value; };
  return refreshMemory(new MemoryRepository(), { agentReach: agentReachEnabled(), lowUsage: process.env.RAREBIRD_LOW_USAGE === "true",
    scoring: process.env.RAREBIRD_SCORING_ENABLED === "true" && !!process.env.TYPESAFE_API_KEY,
    questionCap: integer("RAREBIRD_DAILY_QUESTION_CAP", 30000, 50000), callCap: integer("RAREBIRD_DAILY_MODEL_CALL_CAP", 480, 480),
    polymarket: options.polymarketPairs === true && process.env.RAREBIRD_POLYMARKET_PAIRS !== "false",
    kalshi: options.kalshi === true && kalshiEnabled(),
    minuteCandles: options.minuteCandles === true && process.env.RAREBIRD_MINUTE_CANDLES !== "false" && process.env.RAREBIRD_HYPERLIQUID_UI === "true",
    hyperliquid: process.env.RAREBIRD_HYPERLIQUID_ENABLED === "true" });
}
