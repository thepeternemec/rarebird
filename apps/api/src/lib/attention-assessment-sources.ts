import { SEED_BEATS, usefulAttentionEvidence, cryptoCatalogBeatId, type AttentionCandidate, type AttentionMarketObservation, type QuantBundle, type StockScreenResult } from "@rarebird/contracts";
import type { Sql } from "@rarebird/db";
import { cryptoMarkets } from "./market.js";
import { aggregateStockAttention, type AttentionMapping, type AttentionPair } from "./stock-attention.js";
import { stockFeedConfig } from "./stock-screener-provider.js";
import { buildEmergingContext, retainedEmergingEvidence, type EmergingSourceRow } from "./emerging-context.js";

const iso = (n: number) => new Date(n).toISOString();
const stamp = (v: unknown): string | null => v == null ? null : v instanceof Date ? v.toISOString() : String(v);
const decode = <T>(v: unknown): T => (typeof v === "string" ? JSON.parse(v) : v) as T;
const catalog = new Map(SEED_BEATS.map(a => [a.beat_id, a]));
const direction = (n: number) => n > 0 ? "up" as const : n < 0 ? "down" as const : "flat" as const;
const current = (at: string, now: number, age: number) => Number.isFinite(Date.parse(at)) && Date.parse(at) <= now && now - Date.parse(at) < age;
const finite = (v: unknown): v is number => typeof v === "number" && Number.isFinite(v);
export type AttentionSourceCoverage = { market_assets: number; news_assets: number; truncated: boolean; notes: string[] };

/** Independent triggers: neither volume nor relative-price candidates require reporting. */
export function stockAttentionObservation(row: StockScreenResult, source: string, now: number): AttentionMarketObservation | null {
  const m = row.metrics;
  if (!m || !(["quiet", "candidate", "extended"].includes(row.state) || row.state === "data_hold" && row.reason_code === "wide_spread") || !current(m.measured_at, now, 150_000)
    || !current(m.quote_at, now, 150_000) || ![m.asset_return_bps, m.relative_return_bps, m.residual_z, m.relative_volume, m.spread_bps].every(finite)
    || m.relative_volume < 0 || m.spread_bps < 0) return null;
  const relative = Math.abs(m.residual_z) >= 2.5 && Math.abs(m.relative_return_bps) >= 20;
  const volume = m.relative_volume >= 2, liquidity = m.spread_bps >= 15;
  const reasons = [relative ? "The relative move exceeds 2.5 baseline deviations and 20 basis points." : "", volume ? "Volume is at least twice its intraday baseline." : "", liquidity ? "The observed quote spread is at least 15 basis points; this is a liquidity watch, never a tradable setup." : ""].filter(Boolean);
  return { id: `stock:${row.beat_id}:${m.measured_at}`, observed_at: m.measured_at, known_at: m.measured_at,
    window_start: iso(Date.parse(m.measured_at) - 5 * 60_000), window_end: m.measured_at, expires_at: iso(Date.parse(m.measured_at) + 5 * 60_000),
    source, source_url: "https://alpaca.markets/data", scope: "US regular-session shares versus SPY; five-minute window with an intraday baseline, not a whole-market or consolidated-volume claim.",
    direction: direction(m.asset_return_bps), return_percent: m.asset_return_bps / 100, relative_return_percent: m.relative_return_bps / 100,
    residual_z: m.residual_z, relative_volume: m.relative_volume, volatility_ratio: null, spread_bps: m.spread_bps,
    unusual: relative || volume || liquidity, detector: "stored-stock-relative-volume-liquidity-v1", baseline_status: "ready", reasons };
}

/** The pilot's pre-window fit and non-overlapping historical tests remain intact. */
export function pilotAttentionObservation(beatId: string, bundle: QuantBundle, now: number): AttentionMarketObservation | null {
  const { market, research } = bundle;
  if (market.status !== "ready" || !market.observed_at || !current(market.observed_at, now, 5 * 60_000)
    || !current(bundle.computed_at, now, 5 * 60_000) || research?.status !== "ready") return null;
  const window = [...research.windows].filter(w => w.status !== "insufficient").sort((a, b) =>
    Number(b.status === "unusual") - Number(a.status === "unusual") || Math.abs(b.residual_z ?? 0) - Math.abs(a.residual_z ?? 0))[0];
  if (!window || !current(window.end_at, now, 10 * 60_000)) return null;
  const measured = market.windows.find(w => w.minutes === window.minutes && w.start_at === window.start_at && w.end_at === window.end_at);
  const volume = window.volume_ratio !== null && window.volume_ratio >= 2;
  const volatility = window.volatility_ratio !== null && window.volatility_ratio >= 1.8;
  const acceleration = finite(market.return_acceleration) ? market.return_acceleration * 100 : null;
  const accelerating = acceleration !== null && Math.abs(acceleration) >= 0.2;
  return { id: `pilot:${beatId}:${window.end_at}:${window.minutes}`, observed_at: market.observed_at, known_at: bundle.computed_at,
    window_start: window.start_at, window_end: window.end_at,
    expires_at: iso(Math.min(Date.parse(market.observed_at), Date.parse(bundle.computed_at)) + 10 * 60_000),
    source: market.instrument?.venue ?? "Kraken", source_url: "https://www.kraken.com", scope: `${market.instrument?.symbol ?? beatId}; ${market.benchmark.label}; venue-specific pilot, not consolidated shares or crypto liquidity.`,
    direction: measured ? direction(measured.asset_return) : window.direction, return_percent: measured ? measured.asset_return * 100 : null,
    relative_return_percent: window.residual_return === null ? null : window.residual_return * 100, residual_z: window.residual_z,
    relative_volume: window.volume_ratio, volatility_ratio: window.volatility_ratio, spread_bps: market.book?.spread_bps ?? null, acceleration_percent: acceleration,
    unusual: window.status === "unusual" || volume || volatility || accelerating, detector: research.detector_version, baseline_status: "ready",
    reasons: [window.status === "unusual" ? "An independently detected unusual relative move against pre-window fits and historical windows." : "",
      volume ? "Window volume is at least twice the median historical window." : "", volatility ? "Pre-window relative volatility exceeds its fitted baseline." : "",
      accelerating ? "Consecutive five-minute residual returns differ by at least 0.2 percentage points; an uncalibrated acceleration screen, not a prediction." : ""].filter(Boolean) };
}

type CryptoRow = { id: string; symbol: string; name: string; observed_at: string | null; change_1h: number | null; change_24h: number | null };
/** Broad coverage is a disclosed movement screen, NOT an anomaly statistic or liquidity measurement. */
export function cryptoAttentionObservations(rows: CryptoRow[], sourceUrl: string, now: number): Map<string, AttentionMarketObservation> {
  const output = new Map<string, AttentionMarketObservation>();
  // A cash-pegged token is expected to diverge from BTC. Its own move can still
  // flag a possible depeg, but BTC-relative movement alone must not flag it.
  // Pinned provider identities, never a live symbol or a price-near-$1 guess.
  const pegged = new Set(["tether", "usd-coin", "dai", "ethena-usde", "first-digital-usd", "paypal-usd", "true-usd", "usdd", "usds", "paxos-standard", "ripple-usd", "frax", "global-dollar", "gusd", "usdt0", "liquity-usd", "euro-coin", "stasis-eurs", "cap-usd"]);
  const btc = rows.find(r => r.id === "bitcoin" && r.observed_at && current(r.observed_at, now, 5 * 60_000));
  for (const row of rows) {
    if (!row.observed_at || !current(row.observed_at, now, 5 * 60_000) || !finite(row.change_1h)) continue;
    const beatId = cryptoCatalogBeatId(row.id), asset = beatId ? catalog.get(beatId) : undefined;
    if (!asset || asset.asset !== "crypto") continue;
    const change = row.change_1h * 100;
    const relative = !pegged.has(row.id) && btc && finite(btc.change_1h) && Math.abs(Date.parse(btc.observed_at!) - Date.parse(row.observed_at)) <= 60_000 ? (row.change_1h - btc.change_1h) * 100 : null;
    const unusual = Math.abs(change) >= 1 || Math.abs(change) >= 0.5 && relative !== null && Math.abs(relative) >= 0.75;
    output.set(asset.beat_id, { id: `crypto:${asset.beat_id}:${row.observed_at}`, observed_at: row.observed_at, known_at: iso(now),
      window_start: iso(Date.parse(row.observed_at) - 3600_000), window_end: row.observed_at, expires_at: iso(Date.parse(row.observed_at) + 5 * 60_000),
      source: "CoinGecko", source_url: sourceUrl, scope: "Pinned CoinGecko provider ID linked to the catalog; provider rolling one-hour return. Broad movement screen only; no per-asset historical unusualness, volume or liquidity baseline. Recognized cash-pegged tokens are screened on their own return, not against Bitcoin.",
      direction: direction(change), return_percent: change, context_24h_return_percent: finite(row.change_24h) ? row.change_24h * 100 : null, relative_return_percent: relative, residual_z: null, relative_volume: null, volatility_ratio: null, spread_bps: null,
      unusual, detector: "crypto-hourly-movement-heuristic-v3", baseline_status: "insufficient",
      reasons: unusual ? ["Hourly move exceeds 1%, or moves at least 0.5% and differs from Bitcoin by at least 0.75 percentage points; an uncalibrated movement threshold, not an anomaly probability."] : [] });
  }
  return output;
}

/** Bounded identifiers first; exact original source hydration only after selection. */
export const ATTENTION_MAPPINGS_SQL = `with selected as materialized (
    select j.job_id,r.report_id,row_number() over(order by r.published_at desc,r.report_id,j.beat_id) as selection_order
    from public.event_flow_reports r join public.event_flow_jobs j on j.left_report_id=r.report_id and j.kind='mapping'
    where r.published_at>=to_timestamp($1)-interval '24 hours' and r.published_at<=to_timestamp($1)
    order by r.published_at desc,r.report_id,j.beat_id limit $2
  ) select s.selection_order,j.beat_id,r.report_id,m.event_id,r.title,r.url,r.source,r.provider_uri,r.published_at,r.first_seen_at,a.excerpt,j.status,j.p1,j.p2,
    j.novelty_probability,j.materiality_probability,j.model,j.request_hash,j.scored_at
    from selected s join public.event_flow_reports r on r.report_id=s.report_id
    join public.event_flow_jobs j on j.job_id=s.job_id
    left join public.event_flow_members m on m.report_id=r.report_id
    left join lateral (
      select original.excerpt from public.news_articles original where original.id=r.source_news_id
        and date_trunc('milliseconds',original.first_indexed_at)=date_trunc('milliseconds',r.first_seen_at)
        and original.title=r.title and original.url=r.url and original.source=r.source and original.provider_uri=r.provider_uri
      limit 1
    ) a on true`;

export async function loadAttentionCandidates(sql: Sql, now = Date.now(), fetchCrypto: typeof cryptoMarkets = cryptoMarkets): Promise<{ candidates: AttentionCandidate[]; coverage: AttentionSourceCoverage }> {
  const notes: string[] = [], market = new Map<string, AttentionMarketObservation>();
  const config = stockFeedConfig();
  const [stockRows, pilotRows, crypto] = await Promise.all([
    config.configured ? sql.unsafe<Array<{ snapshot: unknown; last_error: string | null }>>("select snapshot,last_error from public.rarebird_stock_worker where id=$1", [config.feed]).catch(() => []) : Promise.resolve([]),
    sql.unsafe<Array<{ beat_id: string; bundle: unknown }>>("select beat_id,bundle from public.newsbeat_quant_contexts where context_id='fundamentals' limit 10").catch(() => []),
    fetchCrypto({ noStale: true }).catch(() => null),
  ]);
  const stock = stockRows[0];
  let stockCurrent = false;
  if (stock?.snapshot && !stock.last_error) {
    const snapshot = decode<{ at: string; session_open: boolean; coverage: StockScreenResult[] }>(stock.snapshot);
    stockCurrent = snapshot.session_open && current(snapshot.at, now, 150_000);
    if (stockCurrent) for (const row of snapshot.coverage) {
      const observation = stockAttentionObservation(row, `Alpaca ${config.feed}`, now); if (observation) market.set(row.beat_id, observation);
    }
  }
  if (crypto) for (const [id, row] of cryptoAttentionObservations(crypto.data.assets, crypto.source_url, now)) market.set(id, row);
  for (const row of pilotRows) {
    // Never substitute a tokenized-equity instrument for actual listed-share measurements.
    if (catalog.get(row.beat_id)?.asset !== "crypto") continue;
    const observation = pilotAttentionObservation(row.beat_id, decode<QuantBundle>(row.bundle), now); if (observation) market.set(row.beat_id, observation);
  }
  if (!stockCurrent) notes.push("Listed-stock measurements are unavailable or the session is closed, not a quiet-market finding; stock news can still be assessed.");
  if (!crypto) notes.push("Broad crypto market data is unavailable; existing pilot observations and news remain independent.");
  const cryptoCoverage = crypto?.data.catalog_coverage;
  if (cryptoCoverage && (cryptoCoverage.unmapped.length || cryptoCoverage.missing.length || cryptoCoverage.unavailable.length || cryptoCoverage.quoted < cryptoCoverage.total)) {
    notes.push(`Crypto price coverage: ${cryptoCoverage.quoted} quoted of ${cryptoCoverage.total} catalog assets; ${cryptoCoverage.unmapped.length} unresolved identities, ${cryptoCoverage.missing.length} missing rows and ${cryptoCoverage.unavailable.length} unavailable catalog-batch identities. Returned observations still require current timestamps and hourly movement data.`);
  }
  const maximum = 12_000;
  // PostgreSQL originals retain microseconds; the event writer passes through JS Date milliseconds.
  // Match that precision (<1ms tolerance) plus exact immutable source identity, never fabricate prose.
  const mappings = await sql.unsafe<Array<AttentionMapping & { selection_order: string | number; first_seen_at: unknown; event_id: string | null; excerpt: string | null; provider_uri: string }>>(ATTENTION_MAPPINGS_SQL, [now / 1000, maximum + 1]).catch(() => { notes.push("Stored news mappings could not be read. Missing matches do not mean no news exists."); return []; });
  // Sort the bounded response by its database-assigned ordinal, avoiding a disk
  // sort of wide original headlines/excerpts while preserving exact SQL ordering.
  mappings.sort((a, b) => Number(a.selection_order) - Number(b.selection_order));
  const selected = mappings.slice(0, maximum), ids = [...new Set(selected.map(r => r.report_id))];
  const pairs = ids.length ? await sql.unsafe<Array<AttentionPair & { status: string }>>(`select left_report_id,right_report_id,p1,p2,status from public.event_flow_jobs
    where kind='pair' and left_report_id=any($1::text[]) and right_report_id=any($1::text[]) order by job_id limit 20001`, [ids]) : [];
  const normalized = selected.map(r => ({ ...r, published_at: stamp(r.published_at), scored_at: stamp(r.scored_at) }));
  const state = { feed_rows: 0, feed_rows_ahead_of_cursor: 0, worker_status: "unknown", worker_last_success_at: null, truncated: mappings.length > maximum,
    pending_comparisons: pairs.filter(p => ["pending", "running"].includes(p.status)).length, failed_comparisons: pairs.filter(p => p.status === "failed").length };
  const feeds = ["equity", "crypto"].map(asset => aggregateStockAttention(normalized, pairs.slice(0, 20000).filter(p => p.status === "scored"), state, now, 2000, asset as "equity" | "crypto", 24));
  const news = feeds.flatMap(feed => feed.ranking);
  const incomplete = feeds.some(feed => feed.coverage.grouping_truncated || feed.coverage.pending_mappings > 0 || feed.coverage.failed_mappings > 0 || feed.coverage.incomplete_mappings > 0 || feed.coverage.pending_comparisons > 0 || feed.coverage.failed_comparisons > 0);
  if (incomplete) notes.push("News scoring/grouping coverage is incomplete; absent matches must not be read as no relevant reporting.");
  const firstSeen = new Map(selected.map(r => [r.report_id, stamp(r.first_seen_at)]));
  const eventIds = new Map(selected.filter(r => r.event_id).map(r => [r.report_id, r.event_id!]));
  const byNews = new Map(news.map(r => [r.beat_id, r]));
  const candidates: AttentionCandidate[] = [];
  for (const id of new Set([...market.keys(), ...byNews.keys()])) {
    const asset = catalog.get(id); if (!asset || asset.asset && asset.asset !== "crypto" && asset.asset !== "equity") continue;
    const evidence = byNews.get(id)?.evidence ?? [], observation = market.get(id) ?? null;
    // Quiet measurements without relevant news are coverage, not paid model candidates.
    if (!observation?.unusual && !evidence.length) continue;
    candidates.push({ beat_id: id, ticker: asset.ticker, label: asset.label, asset: asset.asset === "crypto" ? "crypto" : "equity", market: observation,
      news: evidence.map(e => ({ report_id: e.report_id, ...(eventIds.has(e.report_id) ? { event_id: eventIds.get(e.report_id)! } : {}), title: e.title, url: e.url, source: e.source, published_at: e.published_at,
        known_at: firstSeen.get(e.report_id) ?? null, identity: e.identity, relevance: e.relevance, novelty: e.novelty, materiality: e.materiality, cluster_reports: e.cluster_reports, model: e.model, request_hash: e.request_hash, scored_at: e.scored_at })),
      news_coverage: `Bounded latest-day stored accepted Jev mappings; up to ${maximum} candidates, strongest three complete-link deduplicated clusters per asset. Sampling and incomplete scoring can miss relevant reports; an absent match is not an explanation or proof of no news.` });
  }
  // Preserve prior event reports before the strongest-three presentation truncation.
  const contextRows: EmergingSourceRow[] = selected.filter(r => r.status === "scored" && usefulAttentionEvidence(r.beat_id, { title: r.title, identity: r.p1 ?? 0, relevance: r.p2 ?? 0, materiality: r.materiality_probability ?? 0 }))
    .map(r => ({ ...r, published_at: stamp(r.published_at), known_at: stamp(r.first_seen_at) }));
  let memoryUnavailable = false;
  const retained = await sql.unsafe<Array<{ beat_id: string; context: unknown; context_omitted: string | null }>>(`select j.beat_id,j.record->'emerging'->'context' as context,j.record->>'context_omitted' as context_omitted
    from public.attention_event_journal j where j.updated_at>=to_timestamp($1)-interval '7 days'
    and j.beat_id=any($2::text[]) order by j.updated_at desc,j.id limit 10000`, [now / 1000, candidates.map(c => c.beat_id)])
    .catch(() => { memoryUnavailable = true; notes.push("Emerging event memory is unavailable; missing prior context is unknown, not a new fact."); return []; });
  const contextual = candidates.map(c => ({ ...c, emerging_context: buildEmergingContext(c, contextRows,
    retainedEmergingEvidence(retained.filter(r => r.beat_id === c.beat_id && !r.context_omitted).map(r => decode(r.context))), mappings.length > maximum || memoryUnavailable || retained.some(r => r.beat_id === c.beat_id && r.context_omitted === "size_limit")) }));
  if (retained.some(r => r.context_omitted)) notes.push("Some retained journal contexts exceeded its size cap and were omitted explicitly; only context hashes and paid request references remain, never reconstructed excerpts.");
  const sourcePartial = mappings.length > maximum || pairs.length > 20000 || incomplete || notes.length > 0;
  notes.push("Emerging compares at most six earlier exact-asset reports, prioritizing four same-event priors; novelty is relative to supplied evidence, not exhaustive historical coverage. Only literal retained excerpts are used. Missing excerpts, guidance, consensus vintages and milestone sources remain unknown.");
  return { candidates: contextual, coverage: { market_assets: market.size, news_assets: byNews.size, truncated: sourcePartial, notes } };
}
