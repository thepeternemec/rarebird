import { SEED_BEATS, type StockAttentionResponse, type StockAttentionEvidence } from "@rarebird/contracts";

export const ATTENTION_WINDOW_MS = 4 * 60 * 60 * 1000;
export const ATTENTION_MAPPING_LIMIT = 20_000;
export type AttentionAsset = "equity" | "crypto";
// Indices, commodities, bonds and ETFs belong to neither attention list.
const assetClass = (value: string | undefined): AttentionAsset | null =>
  value === "crypto" ? "crypto" : value === undefined || value === "equity" ? "equity" : null;
export const ATTENTION_ASSETS = SEED_BEATS.flatMap(asset => {
  const attention_class = assetClass(asset.asset);
  return attention_class ? [{ ...asset, attention_class }] : [];
});
export const attentionAssetIds = (type: AttentionAsset) => ATTENTION_ASSETS.filter(a => a.attention_class === type).map(a => a.beat_id);
const catalog = new Map(ATTENTION_ASSETS.map(a => [a.beat_id, a]));
export type AttentionMapping = {
  beat_id: string; report_id: string; title: string; url: string; source: string; published_at: string | null;
  status: string; p1: number | null; p2: number | null; novelty_probability: number | null; materiality_probability: number | null;
  positive_development_probability?: number | null; negative_development_probability?: number | null;
  model: string | null; request_hash: string | null; scored_at: string | null;
};
export type AttentionPair = { left_report_id: string; right_report_id: string; p1: number | null; p2: number | null };
export type AttentionContext = { feed_rows: number; feed_rows_ahead_of_cursor: number; worker_status: string; worker_last_success_at: string | null; truncated: boolean;
  pending_comparisons: number; failed_comparisons: number };
const unit = (n: unknown): n is number => typeof n === "number" && Number.isFinite(n) && n >= 0 && n <= 1;
// Preserve punctuation, signs and numbers: +10% and -10%, or a question and a claim, are not exact copies.
const titleKey = (s: string) => s.normalize("NFKC").toLowerCase().replace(/\s+/gu, " ").trim();
const pairKey = (a: string, b: string) => JSON.stringify([a, b].sort());

/** Acceptance floors. Equities keep the app-wide display policy; crypto headlines are
 *  routinely market roundups rather than one exact asset, so identity runs lower there.
 *  The crypto floor is an explicit, uncalibrated research heuristic, never a claim of certainty. */
export const ATTENTION_FLOOR: Record<AttentionAsset, { identity: number; relevance: number }> = {
  equity: { identity: 0.85, relevance: 0.70 },
  crypto: { identity: 0.75, relevance: 0.70 },
};

/** A bounded attention index, not an independence calculation or joint probability. */
export function attentionScore(strengths: number[]): number {
  const [a = 0, b = 0, c = 0] = [...strengths].sort((x, y) => y - x);
  return 100 * (a + (1 - a) * (0.25 * b + (1 - 0.25 * b) * 0.125 * c));
}

export function aggregateStockAttention(rows: AttentionMapping[], pairs: AttentionPair[], context: AttentionContext,
  now = Date.now(), limit = 10, type: AttentionAsset = "equity", windowHours = 4): StockAttentionResponse {
  const start = now - windowHours * 3600000;
  const adaptive = windowHours > 4;
  const inClass = (beatId: string) => catalog.get(beatId)?.attention_class === type;
  // Publication time, not ingestion or model time: late old reports never become fresh catalysts.
  const windowRows = rows.filter(r => inClass(r.beat_id) && r.published_at !== null
    && Date.parse(r.published_at) >= start && Date.parse(r.published_at) <= now);
  const workerTime = Date.parse(context.worker_last_success_at ?? "");
  const workerFresh = Number.isFinite(workerTime) && workerTime <= now && now - workerTime <= 5 * 60_000
    && !["failed", "disabled", "budget_exhausted", "unavailable"].includes(context.worker_status);
  const coverage: StockAttentionResponse["coverage"] = {
    catalog_assets: ATTENTION_ASSETS.filter(a => a.attention_class === type).length, feed_rows_in_window: context.feed_rows, feed_rows_ahead_of_cursor: context.feed_rows_ahead_of_cursor, mapping_candidates: windowRows.length,
    complete_mappings: 0, pending_mappings: 0, failed_mappings: 0, incomplete_mappings: 0, excluded_mappings: 0,
    eligible_mappings: 0, ranked_stocks: 0, returned_stocks: 0, mapping_limit: ATTENTION_MAPPING_LIMIT,
    pending_comparisons: context.pending_comparisons, failed_comparisons: context.failed_comparisons, grouping_truncated: false,
    truncated: context.truncated, worker_last_success_at: context.worker_last_success_at, worker_status: context.worker_status,
    worker_fresh: workerFresh, latest_source_at: windowRows.map(r => r.published_at!).sort().at(-1) ?? null,
  };
  const byStock = new Map<string, StockAttentionEvidence[]>();
  for (const r of windowRows) {
    if (r.status === "pending" || r.status === "running") { coverage.pending_mappings++; continue; }
    if (r.status === "failed") { coverage.failed_mappings++; continue; }
    const { p1: identity, p2: relevance, novelty_probability: novelty, materiality_probability: materiality } = r;
    const scoredAt = Date.parse(r.scored_at ?? "");
    if (r.status !== "scored" || !unit(identity) || !unit(relevance) || !unit(novelty) || !unit(materiality)
      || !r.model || !r.request_hash || !Number.isFinite(scoredAt) || scoredAt > now) {
      coverage.incomplete_mappings++; continue;
    }
    coverage.complete_mappings++;
    const floor = ATTENTION_FLOOR[type];
    if (identity < floor.identity || relevance < floor.relevance) { coverage.excluded_mappings++; continue; }
    coverage.eligible_mappings++;
    const product = identity * relevance * novelty * materiality;
    const halfLife = adaptive ? 2 + 10 * novelty * materiality : 2;
    const recency_weight = Math.pow(2, -(now - Date.parse(r.published_at!)) / (halfLife * 3600000));
    const evidence: StockAttentionEvidence = {
      report_id: r.report_id, title: r.title, url: r.url, source: r.source, published_at: r.published_at!,
      identity, relevance, novelty, materiality, product, recency_weight, contribution: product * recency_weight,
      cluster_reports: 1, positive_development_probability: r.positive_development_probability ?? null, negative_development_probability: r.negative_development_probability ?? null, model: r.model, request_hash: r.request_hash, scored_at: r.scored_at!,
    };
    const stockReports = byStock.get(r.beat_id) ?? [];
    stockReports.push(evidence);
    byStock.set(r.beat_id, stockReports);
  }
  const same = new Set<string>(), neighbors = new Map<string, Set<string>>();
  for (const p of pairs) {
    if (!((unit(p.p1) && p.p1 >= 0.9) || (unit(p.p2) && p.p2 >= 0.9))) continue;
    same.add(pairKey(p.left_report_id, p.right_report_id));
    for (const [a, b] of [[p.left_report_id, p.right_report_id], [p.right_report_id, p.left_report_id]]) {
      const adjacent = neighbors.get(a!) ?? new Set<string>(); adjacent.add(b!); neighbors.set(a!, adjacent);
    }
  }
  const ranking: StockAttentionResponse["ranking"] = [];
  let comparisons = 0;
  // The CPU budget is deterministic and bounds complete-link worst cases separately from SQL deadlines.
  for (const [beatId, reports] of [...byStock].sort(([a], [b]) => a.localeCompare(b))) {
    if (coverage.grouping_truncated) break;
    reports.sort((a, b) => b.contribution - a.contribution || a.report_id.localeCompare(b.report_id));
    const titles = new Map(reports.map(r => [r.report_id, titleKey(r.title)]));
    const equivalent = (a: StockAttentionEvidence, b: StockAttentionEvidence) => a.report_id === b.report_id
      || a.url === b.url || (!!titles.get(a.report_id) && titles.get(a.report_id) === titles.get(b.report_id))
      || same.has(pairKey(a.report_id, b.report_id));
    const clusters: StockAttentionEvidence[][] = [];
    const indexes = new Map<string, Set<number>>();
    const keys = (r: StockAttentionEvidence) => [JSON.stringify(["id", r.report_id]), JSON.stringify(["url", r.url]),
      ...(titles.get(r.report_id) ? [JSON.stringify(["title", titles.get(r.report_id)])] : [])];
    for (const report of reports) {
      const candidates = new Set<number>();
      for (const key of [...keys(report), ...[...(neighbors.get(report.report_id) ?? [])].map(id => JSON.stringify(["id", id]))]) {
        for (const index of indexes.get(key) ?? []) candidates.add(index);
      }
      let chosen: number | undefined;
      for (const index of [...candidates].sort((a, b) => a - b)) {
        let matches = true;
        for (const member of clusters[index]!) {
          if (++comparisons > 200_000) { coverage.grouping_truncated = true; matches = false; break; }
          if (!equivalent(member, report)) { matches = false; break; }
        }
        if (coverage.grouping_truncated) break;
        if (matches) { chosen = index; break; }
      }
      if (coverage.grouping_truncated) break; // Unprocessed reports add no speculative score boost.
      const index = chosen ?? clusters.length;
      if (chosen === undefined) clusters.push([report]); else clusters[index]!.push(report);
      for (const key of keys(report)) { const set = indexes.get(key) ?? new Set<number>(); set.add(index); indexes.set(key, set); }
    }
    const evidence = clusters.slice(0, 3).filter(c => c[0]!.contribution > 0).map(c => ({ ...c[0]!, cluster_reports: c.length }));
    if (!evidence.length) continue; // Zero evidence strength is not a recommendation to investigate.
    const asset = catalog.get(beatId)!;
    ranking.push({ rank: 1, beat_id: beatId, ticker: asset.ticker, label: asset.label,
      score: attentionScore(evidence.map(e => e.contribution)), eligible_reports: reports.length,
      evidence_clusters: clusters.length, suppressed_reports: clusters.reduce((n, c) => n + c.length - 1, 0),
      contributing_clusters: evidence.length, source_count: new Set(reports.map(r => r.source.trim().toLowerCase())).size,
      latest_source_at: reports.map(r => r.published_at).sort().at(-1)!, evidence });
  }
  ranking.sort((a, b) => b.score - a.score || a.beat_id.localeCompare(b.beat_id));
  coverage.ranked_stocks = ranking.length;
  const selected = ranking.slice(0, limit).map((r, i) => ({ ...r, rank: i + 1 }));
  coverage.returned_stocks = selected.length;
  const partial = !workerFresh || context.truncated || coverage.grouping_truncated || context.pending_comparisons > 0 || context.failed_comparisons > 0 || context.feed_rows_ahead_of_cursor > 0 || coverage.pending_mappings > 0 || coverage.failed_mappings > 0 || coverage.incomplete_mappings > 0;
  return {
    status: partial ? "partial" : selected.length ? "ready" : "empty", asset: type, gates: ATTENTION_FLOOR[type],
    generated_at: new Date(now).toISOString(),
    valid_until: new Date(now + 60_000).toISOString(), method: adaptive ? "asset-attention-v2" : "asset-attention-v1",
    window: { start: new Date(start).toISOString(), end: new Date(now).toISOString(), hours: windowHours, clock: "published_at" },
    ranking: selected, coverage,
    limitations: [
      "Research attention index (0–100), not a calibrated probability, market-direction forecast, buy/sell recommendation or validated trading edge.",
      "Title-only semantic judgments. Novelty has not been verified against comprehensive prior coverage or market expectations; high novelty does not establish that news is unpriced.",
      "Equity and crypto are ranked separately and never compete in one list. The identity and relevance gates are the shared display policy, not a per-asset-class calibration; crypto tickers also collide with ordinary words, so identity errors are especially plausible there.",
      `Report strength = identity × relevance × novelty × materiality × recency decay. Requires identity >= ${ATTENTION_FLOOR[type].identity} and relevance >= ${ATTENTION_FLOOR[type].relevance}; all four scores and provenance must be present.`,
      type === "crypto"
        ? "The crypto identity floor is lower than the equity floor because crypto headlines are often market roundups naming several assets. The 0.75 floor is an uncalibrated research heuristic, not a claim that identity is reliable."
        : "Equities use the app-wide display policy for accepted mappings.",
      "Exact URL/title copies or stored same-event/duplicate scores >= 0.90 form complete-link evidence clusters; only the strongest report per cluster contributes. Uncompared reports may still overlap; clusters and publisher counts do not establish independence.",
      "For the strongest three cluster strengths a,b,c: score = 100 × [a + (1-a) × (0.25b + (1-0.25b) × 0.125c)]. Remaining clusters do not increase the score. This saturation rule is heuristic, not a probability union.",
      `Rolling ${windowHours}-hour publication window, using original publication time. ${adaptive ? "Adaptive half-life = 2 + 10 × novelty × materiality hours (2–12h); older material developments decay gradually." : "Two-hour half-life."} Future/missing publication times are excluded; ingestion/scoring never refreshes source age.`,
      "Known pending/failed comparisons make coverage partial. A deterministic 200,000-check grouping budget can stop clustering; grouping_truncated means cluster/rank counts are lower bounds and unprocessed evidence adds no score.",
      "Fresh-headline sampling prefers financial vocabulary and rotates topics within a bounded queue. Retrieval heuristics do not set scores, and sampled coverage is neither uniform nor a full four-hour market scan.",
      `Ranks compare available stored ${type} mappings only, not the whole ${type} market or an unusualness baseline. Missing scores are excluded, never imputed as zero. Reads perform no collection, inference, notifications or trades.`,
    ],
  };
}
