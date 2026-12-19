import { predictionMarketHref, type PredictionMarket } from "./prediction-evidence";

export const POLYMARKET_SNAPSHOT_MS = 5 * 60_000;

export type HomeMarket = Pick<PredictionMarket, "id" | "question" | "slug" | "event_slug" | "end_date" | "volume_24h" | "price_change_1d" | "outcomes"> & { active?: boolean | null; closed?: boolean | null; archived?: boolean | null; accepting_orders?: boolean | null };

/** Keep the same first eligible quote in both the feed and the full contract picker. */
export function openPolymarketMarkets<T extends HomeMarket>(markets: T[], now: number): T[] {
  const seen = new Set<string>();
  return markets.filter(market => {
    if (!market || !market.id || seen.has(market.id) || typeof market.question !== "string" || !market.question.trim()
      || typeof market.slug !== "string" || !predictionMarketHref(market) || market.active !== true || market.closed !== false
      || market.archived === true || market.accepting_orders === false) return false;
    if (market.end_date && (!Number.isFinite(Date.parse(market.end_date)) || Date.parse(market.end_date) <= now)) return false;
    if (!Array.isArray(market.outcomes) || market.outcomes.length < 2 || market.outcomes.some(outcome => !outcome
      || typeof outcome.name !== "string" || !outcome.name.trim() || !Number.isFinite(outcome.price) || outcome.price < 0 || outcome.price > 1)) return false;
    seen.add(market.id);
    return true;
  });
}

/** A bounded view of the public market snapshot, not an AI/news relevance rank. */
export function homePolymarketMarkets(markets: HomeMarket[], now: number): HomeMarket[] {
  return openPolymarketMarkets(markets, now).sort((a, b) => (Number.isFinite(b.volume_24h) ? b.volume_24h! : -1) - (Number.isFinite(a.volume_24h) ? a.volume_24h! : -1)).slice(0, 8);
}

export function marketVolume(value: number | null): string {
  if (value === 0) return "$0";
  return value === null || !Number.isFinite(value) || value < 0 ? "—" : new Intl.NumberFormat("en-US", { style: "currency", currency: "USD", notation: "compact", maximumFractionDigits: 1 }).format(value);
}

export function marketChange(value: number | null): string {
  return value === null || !Number.isFinite(value) || Math.abs(value) > 1 ? "—" : `${value > 0 ? "+" : ""}${(value * 100).toFixed(1)} pp`;
}
