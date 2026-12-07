import { CORE_REQUEST_SCHEMAS, AssetRequestSchema, FeedRequestSchema, SearchRequestSchema, cryptoCatalogPriceId, type Beat, type CoreToolName } from "@rarebird/contracts";
import { matchingTopics, topicById, NewsError } from "./news.js";
import { assetView, resolveResearchAssets } from "./research-core.js";
import { researchQuestion } from "./research.js";
import { usefulNewsPage } from "./useful-news.js";
import { readAttentionAssessments } from "./attention-assessment-store.js";
import { researchStockQuotes } from "./stock-research-quotes.js";
import { prices } from "./market.js";

export const isCoreTool = (name: string): name is CoreToolName => Object.hasOwn(CORE_REQUEST_SCHEMAS, name);
export function resolveCoreAsset(value: string) {
  const resolved = resolveResearchAssets(value, value.startsWith("b_") ? [value] : undefined);
  if (!resolved.issue && resolved.assets.length === 1) return { asset: topicById(resolved.assets[0]!.beat_id), issue: null };
  return { asset: null, issue: { status: resolved.candidates.length || resolved.assets.length > 1 ? "needs_clarification" : "not_found",
    asset: null, candidates: resolved.candidates.length ? resolved.candidates : resolved.assets.map(assetView),
    message: resolved.issue ?? "Choose one exact stock or crypto asset from search." } };
}
export function searchAssets(raw: unknown) {
  const input = SearchRequestSchema.parse(raw);
  const found = matchingTopics(input.query).filter(b => !input.asset_type || (b.asset ?? "equity") === input.asset_type);
  const items = found.slice(input.offset, input.offset + input.limit).map(assetView);
  return { status: items.length ? "ready" : "empty", items, total: found.length, pagination: {
    limit: input.limit, offset: input.offset, has_more: input.offset + items.length < found.length,
    next_offset: input.offset + items.length < found.length ? input.offset + items.length : null },
    limitations: ["Catalog identities are not a guarantee of current market data or scored evidence. Shared tickers require an exact beat_id."] };
}
export type AssetQuote = { status: "fresh" | "stale" | "unavailable" | "unsupported"; price_usd: number | null;
  observed_at: string | null; source: string | null; source_url: string | null; kind: string | null;
  change_percent: number | null; change_horizon: "prior_close" | "24h" | null; coverage: string };
const missingQuote = (status: "unavailable" | "unsupported" = "unavailable"): AssetQuote => ({ status, price_usd: null,
  observed_at: null, source: null, source_url: null, kind: null, change_percent: null, change_horizon: null,
  coverage: "No identified market observation is available; news cannot substitute for a quote." });
export async function readAssetQuote(asset: Beat, now = Date.now()): Promise<AssetQuote> {
  const status = (at: string) => Number.isFinite(Date.parse(at)) && now - Date.parse(at) >= 0 && now - Date.parse(at) < 600000 ? "fresh" as const : "stale" as const;
  if (!asset.asset || asset.asset === "equity" || asset.asset === "etf") {
    const data = await researchStockQuotes([asset.beat_id]);
    const quote = data.prices?.[asset.beat_id];
    if (!quote || quote.symbol !== asset.ticker || Date.parse(quote.observed_at) > now) return missingQuote();
    return { status: status(quote.observed_at), price_usd: quote.price, observed_at: quote.observed_at,
      source: `Alpaca ${data.feed}`, source_url: "https://alpaca.markets/data", kind: quote.kind,
      change_percent: quote.change_percent, change_horizon: "prior_close", coverage: data.coverage };
  }
  if (asset.asset === "crypto") {
    const providerId = cryptoCatalogPriceId(asset.beat_id);
    if (!providerId) return missingQuote("unsupported");
    const data = await prices([providerId], { noStale: true });
    const quote = data.data.assets.find(q => q.id === providerId);
    if (!quote || !Number.isFinite(quote.price_usd) || quote.price_usd <= 0 || Date.parse(quote.observed_at) > now) return missingQuote();
    return { status: status(quote.observed_at), price_usd: quote.price_usd, observed_at: quote.observed_at,
      source: data.source, source_url: data.source_url, kind: "reference_price", change_percent: quote.change_24h == null ? null : quote.change_24h * 100,
      change_horizon: "24h", coverage: `Pinned CoinGecko identity ${providerId}; reference observation, not an execution quote.` };
  }
  return missingQuote("unsupported");
}
const defaultReaders = { quote: readAssetQuote, news: usefulNewsPage, attention: readAttentionAssessments };
export async function assetOverview(raw: unknown, readers = defaultReaders) {
  const { asset: selector } = AssetRequestSchema.parse(raw), resolved = resolveCoreAsset(selector);
  if (!resolved.asset) return resolved.issue;
  const asset = resolved.asset;
  const [quoteRead, newsRead, attentionRead] = await Promise.allSettled([
    readers.quote(asset), readers.news(asset.beat_id), readers.attention({ beat_id: asset.beat_id, limit: 1 }),
  ]);
  const quote = quoteRead.status === "fulfilled" ? quoteRead.value : missingQuote();
  const news = newsRead.status === "fulfilled" ? newsRead.value : { items: [], cursor: null, coverage: { status: "unavailable" } };
  const attention = attentionRead.status === "fulfilled" ? attentionRead.value : { status: "unavailable", ranking: [] };
  const coverage = { quote: quote.status, news: news.coverage.status, attention: attention.status };
  const unavailable = !["fresh", "stale"].includes(quote.status) && news.coverage.status === "unavailable" && attention.status === "unavailable";
  return { status: unavailable ? "unavailable" : quote.status === "fresh" && news.coverage.status === "ready" && ["ready","empty"].includes(attention.status) ? "ready" : "partial",
    generated_at: new Date().toISOString(), asset: assetView(asset), quote, news, attention, coverage,
    limitations: ["Sections fail independently; coverage is bounded. An empty section is not proof of no developments.",
      "Old prices remain labeled stale with their observation time. Headline judgments are not verified facts, price forecasts or trading instructions.",
      "This read never invokes a model, starts collection, sends notifications or trades."] };
}
export async function readCoreFeed(raw: unknown) {
  const input = FeedRequestSchema.parse(raw), resolved = resolveCoreAsset(input.asset);
  if (!resolved.asset) return resolved.issue;
  return { asset: assetView(resolved.asset), ...await usefulNewsPage(resolved.asset.beat_id, input.cursor ?? input.before, undefined, !!input.before) };
}
export async function callCoreTool(name: CoreToolName, raw: unknown, oidcToken?: string | null) {
  if (name === "rarebird_search") return searchAssets(raw);
  if (name === "rarebird_asset") return assetOverview(raw);
  if (name === "rarebird_feed") return readCoreFeed(raw);
  if (name === "rarebird_attention") return readAttentionAssessments(raw);
  return researchQuestion(raw, oidcToken);
}
