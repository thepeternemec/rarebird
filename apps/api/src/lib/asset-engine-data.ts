import { cryptoCatalogPriceId, type AssetEngineRequest, type AssetEngineResponse, type AssetHeadline, type Beat } from "@rarebird/contracts";
import { db } from "./news.js";
import { researchStockQuotes } from "./stock-research-quotes.js";
import { cryptoMarkets } from "./market.js";

const iso = (value: unknown) => value instanceof Date ? value.toISOString() : String(value ?? "");
export type AssetFeed = { headlines: AssetHeadline[]; last_success_at: string | null; has_more: boolean };

/** Raw storage order, before clustering, headline ranking or keyword qualification. */
export async function readAssetFeed(asset: Beat, input: AssetEngineRequest, now: number): Promise<AssetFeed> {
  const sql = db();
  const before = input.before_id ?? "9223372036854775807";
  const [rows, status] = await Promise.all([
    sql`select id::text, title, source, url, published_at, first_indexed_at from news_articles
      where beat_id=${asset.beat_id} and id < ${before}::bigint
      and published_at >= ${new Date(now - 86400_000).toISOString()} and published_at <= ${new Date(now).toISOString()}
      order by id desc limit ${input.limit + 1}`,
    sql`select last_success_at from news_ingestion_status where beat_id=${asset.beat_id} limit 1`,
  ]);
  return { headlines: rows.slice(0, input.limit).map(row => ({ id: String(row.id), title: String(row.title),
    source: String(row.source), url: String(row.url), published_at: iso(row.published_at), first_indexed_at: iso(row.first_indexed_at) })),
    has_more: rows.length > input.limit, last_success_at: status[0]?.last_success_at ? iso(status[0].last_success_at) : null };
}

export function marketFreshness(at: string | null, now: number): "fresh" | "stale" | "unavailable" {
  const time = Date.parse(at ?? "");
  return !Number.isFinite(time) ? "unavailable" : time <= now + 60_000 && now - time <= 30 * 60_000 ? "fresh" : "stale";
}
export async function assetMarketContext(asset: Beat, now: number, readCrypto: typeof cryptoMarkets = cryptoMarkets): Promise<AssetEngineResponse["market"]> {
  const empty: AssetEngineResponse["market"] = { provider: null, instrument: null, status: "unsupported", price_usd: null, observed_at: null, source_url: null };
  // Dollar share quotes are only meaningful for equities and listed funds.
  // Index points, commodity contracts and yields must not become price_usd.
  if (asset.asset && !["equity", "etf", "crypto"].includes(asset.asset)) return empty;
  if (asset.asset !== "crypto") {
    const result = await researchStockQuotes([asset.beat_id]);
    const quote = result.prices?.[asset.beat_id];
    if (quote && quote.symbol !== asset.ticker) return empty;
    return { provider: "alpaca", instrument: asset.ticker, status: marketFreshness(quote?.observed_at ?? null, now),
      price_usd: quote?.price ?? null, observed_at: quote?.observed_at ?? null, source_url: "https://alpaca.markets/data" };
  }
  const id = cryptoCatalogPriceId(asset.beat_id);
  if (!id) return empty;
  // The shared basket serves every mapped asset, not a separate provider request
  // per selected topic. Reads still never invoke inference or collect news.
  const result = await readCrypto();
  const quote = result.data.assets.find(item => item.id === id);
  const price = quote?.price_usd;
  const validPrice = typeof price === "number" && Number.isFinite(price) && price > 0;
  const observed = quote?.observed_at ?? null;
  let status = validPrice ? marketFreshness(observed, now) : "unavailable" as const;
  if (status === "fresh" && result.freshness.status !== "fresh") status = "stale";
  return { provider: "coingecko", instrument: id, status,
    price_usd: validPrice ? price : null, observed_at: observed, source_url: result.source_url };
}
