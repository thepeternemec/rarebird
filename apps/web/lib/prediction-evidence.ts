import type { AttentionAssessmentFeedResponse } from "@rarebird/contracts";
import type { KalshiSnapshot } from "@rarebird/api";

export type KalshiMarket = KalshiSnapshot["markets"][number];
export type KalshiFeed = {
  status: KalshiSnapshot["status"] | "stale";
  generated_at: string | null;
  valid_until: string | null;
  markets: KalshiMarket[];
  crypto?: KalshiSnapshot["crypto"];
  crypto_minute?: boolean;
  crypto_stream?: boolean;
  crypto_generated_at?: string | null;
};

export type PredictionMarket = {
  updated_at?: string | null;
  poly_observed_at?: string;
  kalshi_match?: KalshiMarket;
  kalshi_rule_note?: string;
  id: string; question: string; slug: string; category: string | null; end_date: string | null; resolution_source: string | null;
  event_slug?: string | null;
  volume_24h: number | null; liquidity: number | null; best_bid: number | null; best_ask: number | null;
  price_change_1d: number | null; description: string | null; outcomes: { name: string; price: number }[];
};

/** Gamma market slugs can differ from their parent event. Use the exact
 * submarket path when supplied, otherwise Polymarket's market-slug resolver. */
export function predictionMarketHref(market: Pick<PredictionMarket, "slug" | "event_slug">): string | null {
  const slug = market.slug?.trim();
  if (!slug) return null;
  const event = market.event_slug?.trim();
  return event ? `https://polymarket.com/event/${encodeURIComponent(event)}/${encodeURIComponent(slug)}`
    : `https://polymarket.com/market/${encodeURIComponent(slug)}`;
}

export type PredictionEvidence = {
  report_id: string; title: string; url: string; source: string; published_at: string; expires_at: string;
  beat_id: string; ticker: string; label: string; asset: "equity" | "crypto";
  scores: { identity: number; relevance: number; novelty: number; materiality: number };
  model: string | null; request_hash: string | null; scored_at: string | null;
  attention: {
    score: number; finding: AttentionAssessmentFeedResponse["ranking"][number]["finding"];
    what_changed: string; why_now: string; evaluated_at: string; expires_at: string;
  } | null;
  /** Source-feed heuristic ordering only, never a prediction score or probability. */
  priority?: number;
};

export type PredictionAttentionStory = Pick<PredictionEvidence, "report_id" | "title" | "url" | "source" | "published_at"> & {
  contexts: PredictionEvidence[];
  contracts: PredictionMarket[];
};

/** Invert accepted report → asset retrieval into story-first cards. A repeated
 * source report is one story, not several independent prediction findings.
 * Callers supply read-time-filtered evidence; this never judges contract fit. */
export function predictionAttentionStories(
  rows: { market: PredictionMarket; stories: PredictionEvidence[] }[],
  evidence: PredictionEvidence[],
): PredictionAttentionStory[] {
  const cards = new Map<string, PredictionAttentionStory>();
  for (const row of evidence) {
    let card = cards.get(row.report_id);
    if (!card) {
      card = { report_id: row.report_id, title: row.title, url: row.url, source: row.source,
        published_at: row.published_at, contexts: [], contracts: [] };
      cards.set(row.report_id, card);
    }
    if (!card.contexts.some(context => context.beat_id === row.beat_id)) card.contexts.push(row);
  }
  for (const { market, stories } of rows) {
    for (const story of stories) {
      const card = cards.get(story.report_id);
      // Only attach a contract when its retrieval used one of this story's
      // accepted asset contexts, never a stale or rejected copy with the same id.
      if (card?.contexts.some(context => context === story)
        && !card.contracts.some(contract => contract.id === market.id)) card.contracts.push(market);
    }
  }
  // Put openable market candidates within reach, without inventing a fit score
  // or changing the saved feed order within either group.
  return [...cards.values()].sort((a, b) => Number(b.contracts.length > 0) - Number(a.contracts.length > 0));
}

const WINDOW_MS = 12 * 60 * 60 * 1000;
const time = (value: string | null | undefined) => Date.parse(value ?? "");
const unit = (value: number) => Number.isFinite(value) && value >= 0 && value <= 1;
const accepted = (row: PredictionEvidence) => Object.values(row.scores).every(unit)
  && row.scores.identity >= .90 && row.scores.relevance >= .65 && row.scores.materiality >= .40;
const priority = (row: PredictionEvidence) => row.priority ?? row.attention?.score ?? 0;
const compare = (a: PredictionEvidence, b: PredictionEvidence) => priority(b) - priority(a)
  || time(b.published_at) - time(a.published_at) || a.beat_id.localeCompare(b.beat_id) || a.report_id.localeCompare(b.report_id);

/** Read the same collected stock/crypto feed. Scores remain attached to their
 * original report + asset, not reinterpreted as prediction-market judgments. */
export function collectedPredictionEvidence(feed: AttentionAssessmentFeedResponse | null, now: number): PredictionEvidence[] {
  if (!feed || !Number.isFinite(now) || !(time(feed.valid_until) > now)
    || (feed.generated_at != null && !(time(feed.generated_at) <= now))
    || feed.status === "unavailable" || feed.status === "empty") return [];
  const rows: PredictionEvidence[] = [];
  type Report = Omit<AttentionAssessmentFeedResponse["ranking"][number]["news"][number], "known_at" | "cluster_reports"> & { expires_at?: string; known_at?: string | null };
  type Identity = Pick<PredictionEvidence, "beat_id" | "ticker" | "label" | "asset">;
  const add = (identity: Identity, report: Report, expiry: string, attention: PredictionEvidence["attention"], order: number) => {
    try {
      const url = new URL(report.url);
      if (!["http:", "https:"].includes(url.protocol) || url.username || url.password) return;
    } catch { return; }
    const published = time(report.published_at);
    const expires = Math.min(time(feed.valid_until), time(expiry), published + WINDOW_MS,
      report.expires_at === undefined ? Infinity : time(report.expires_at));
    if (!Number.isFinite(published) || published > now || !(expires > now)
      || (report.known_at != null && !(time(report.known_at) <= now))
      || (report.scored_at != null && !(time(report.scored_at) <= now))) return;
    rows.push({ beat_id: identity.beat_id, ticker: identity.ticker, label: identity.label, asset: identity.asset,
      report_id: report.report_id, title: report.title, url: report.url, source: report.source,
      published_at: report.published_at, expires_at: new Date(expires).toISOString(),
      scores: { identity: report.identity, relevance: report.relevance, novelty: report.novelty, materiality: report.materiality },
      // News provenance is optional on assessments. JEV's assessment model is
      // NOT the report-scoring model and must never fill these missing values.
      model: report.model ?? null, request_hash: report.request_hash ?? null, scored_at: report.scored_at ?? null,
      attention, priority: Number.isFinite(order) ? order : 0 });
  };
  for (const assessment of feed.ranking) {
    if (assessment.created_at != null && !(time(assessment.created_at) <= now)) continue;
    if (!(time(assessment.evaluated_at) <= now) || !(time(assessment.expires_at) > now)) continue;
    const attention = { score: assessment.attention_score, finding: assessment.finding, what_changed: assessment.what_changed,
      why_now: assessment.why_now, evaluated_at: assessment.evaluated_at, expires_at: assessment.expires_at };
    for (const report of assessment.news) add(assessment, report, assessment.expires_at, attention,
      assessment.discovery_priority ?? assessment.attention_score);
  }
  for (const discovery of feed.news_discoveries ?? []) {
    if (discovery.known_at != null && !(time(discovery.known_at) <= now)) continue;
    add(discovery, discovery.report, discovery.expires_at, null, discovery.priority);
  }
  const unique = new Map<string, PredictionEvidence>();
  for (const row of rows) {
    const key = JSON.stringify([row.beat_id, row.report_id]);
    const previous = unique.get(key);
    const scored = time(row.scored_at), priorScored = time(previous?.scored_at);
    // Latest saved report judgment wins, including a later rejection. Equal
    // copies prefer an assessment with actual attention context over discovery.
    if (!previous || (Number.isFinite(scored) ? scored : 0) > (Number.isFinite(priorScored) ? priorScored : 0)
      || ((Number.isFinite(scored) ? scored : 0) === (Number.isFinite(priorScored) ? priorScored : 0)
        && !previous.attention && row.attention)) unique.set(key, row);
  }
  return [...unique.values()].filter(accepted).sort(compare);
}

const normalize = (text: string) => text.normalize("NFKD").replace(/[\u0300-\u036f]/g, "").toLowerCase().replace(/[^a-z0-9]+/g, " ").trim();
// Explicit aliases, not substring/fuzzy ticker guesses. Longer compound token
// names are consumed first so Bitcoin Cash does not become a Bitcoin match.
const CRYPTO_ALIASES = [
  ["BTC", "Bitcoin", "XBT"], ["BCH", "Bitcoin Cash"], ["WBTC", "Wrapped Bitcoin"],
  ["ETH", "Ethereum", "Ether"], ["ETC", "Ethereum Classic"], ["SOL", "Solana"],
  ["XRP", "Ripple"], ["DOGE", "Dogecoin"], ["ADA", "Cardano"], ["BNB", "Binance Coin"],
  ["AVAX", "Avalanche"], ["LINK", "Chainlink"], ["DOT", "Polkadot"], ["SUI", "Sui"],
  ["TRX", "Tron"], ["TON", "Toncoin"], ["LTC", "Litecoin"], ["SHIB", "Shiba Inu"],
] as const;
const aliases = CRYPTO_ALIASES.flatMap((group, index) => group.map(name => ({ name: normalize(name), index })))
  .sort((a, b) => b.name.length - a.name.length);
const AMBIGUOUS_TICKERS = new Set(["link", "dot", "ton"]);
const EQUITY_ALIASES: Record<string, string[]> = {
  goog: ["google", "alphabet"], googl: ["google", "alphabet"], meta: ["meta", "facebook"],
  nvda: ["nvidia"], aapl: ["apple"], msft: ["microsoft"], amzn: ["amazon"],
  tsla: ["tesla"], coin: ["coinbase"], mstr: ["microstrategy"],
};
const GENERIC = new Set(("a an and are as at be by can change changes close closing company corp corporation crypto currency date day end exchange financial for from group holdings if in inc incorporated index industry into is it its limited llc ltd market markets new news of on or plc price prices rate rates report resolution resolve rules share shares stock stocks supply target than that the their this to token tokens trading under value volume was will with year yes no usd us dollar dollars growth technology technologies services global asset assets fund funds trust coin coins").split(" "));
const phrase = (text: string, term: string) => term.length > 0 && (` ${text} `).includes(` ${term} `);

/** Bounded entity retrieval, NOT a verified prediction match. Market-specific
 * relevance, resolution rules and direction still require a separate judgment.
 * Attention only orders candidate stories; it is never a prediction score. */
export function predictionCandidates(market: PredictionMarket, evidence: PredictionEvidence[]): PredictionEvidence[] {
  // Later rule paragraphs often list other companies in a market series.
  // Use only the question and its opening resolution clause for retrieval.
  const clause = market.description?.split(/\n\s*\n|\b(?:note|clarification):/i, 1)[0] ?? "";
  // A BTC/USDT settlement candle is not a request for Tether news. Preserve
  // explicit mentions of stablecoins elsewhere in the question or rules.
  const originalText = `${market.question} ${clause}`.replace(/https?:\/\/\S+/gi, " ")
    .replace(/\b([A-Z0-9]{2,12})\s*\/\s*(?:USDT|USDC|BUSD|DAI)\b/g, "$1");
  // Preserve case before normalizing prose. "keys" in the rules is not KEYS.
  const symbols = new Set((originalText.match(/\$?[a-zA-Z0-9]+/g) ?? [])
    .filter(word => word.startsWith("$") || word === word.toUpperCase())
    .map(word => word.replace(/^\$/, "").toLowerCase()));
  const text = normalize(originalText);
  let remaining = ` ${text} `;
  const known = new Set<number>();
  for (const alias of aliases) {
    if (AMBIGUOUS_TICKERS.has(alias.name) && !symbols.has(alias.name)) continue;
    const needle = ` ${alias.name} `;
    if (remaining.includes(needle)) {
      known.add(alias.index);
      remaining = remaining.split(needle).join(" ");
    }
  }
  const overlaps = (row: PredictionEvidence) => {
    const ticker = normalize(row.ticker), label = normalize(row.label);
    if (row.asset === "equity" && EQUITY_ALIASES[ticker]?.some(name => phrase(text, name))) return true;
    if (row.asset === "crypto") {
      const group = CRYPTO_ALIASES.findIndex(names => names.some(name => normalize(name) === ticker || normalize(name) === label));
      if (group >= 0) return known.has(group);
    }
    // For uncatalogued aliases, require an exact ticker or informative asset
    // name phrase. Shared headline words (e.g. rates/price/market) cannot qualify.
    const name = label.split(" ").filter(word => word.length > 2 && !GENERIC.has(word)).join(" ");
    const usefulTicker = ticker.length >= 3 && !GENERIC.has(ticker) && !/^\d+$/.test(ticker);
    return (usefulTicker && symbols.has(ticker)) || (name.length >= 3 && name !== ticker && phrase(text, name));
  };
  const unique = new Set<string>();
  return evidence.filter(row => {
    const key = JSON.stringify([row.beat_id, row.report_id]);
    if (unique.has(key) || !overlaps(row)) return false;
    unique.add(key);
    return true;
  }).sort(compare).slice(0, 6);
}
