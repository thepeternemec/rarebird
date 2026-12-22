import { openPolymarketMarkets, POLYMARKET_SNAPSHOT_MS } from "./home-polymarket";
import type { PredictionMarket } from "./prediction-evidence";

// The source's price change applies to the first outcome. Never reinterpret
// team names, numeric ranges or a reversed No/Yes pair as a Yes quote.
export function comparableMarket(market: PredictionMarket): boolean {
  if (!Array.isArray(market?.outcomes) || market.outcomes.length !== 2) return false;
  const [yes, no] = market.outcomes;
  return yes?.name === "Yes" && no?.name === "No"
    && [yes.price, no.price].every(p => Number.isFinite(p) && p >= 0 && p <= 1)
    && Math.abs(yes.price + no.price - 1) < 1e-8;
}

export function comparisonQuote(market: PredictionMarket, observedAt: string, now: number) {
  const snapshot = Date.parse(observedAt);
  const deadline = Math.min(snapshot + POLYMARKET_SNAPSHOT_MS, market.end_date ? Date.parse(market.end_date) : Infinity);
  if (!(snapshot <= now && now < deadline) || !comparableMarket(market) || !openPolymarketMarkets([market], now).length) return null;
  const yes = market.outcomes[0]!.price;
  const change = market.price_change_1d;
  return {
    cents: Math.round(yes * 10_000) / 100,
    change: change != null && Number.isFinite(change) && yes - change >= -1e-8 && yes - change <= 1 + 1e-8
      ? Math.round(change * 10_000) / 100 : null,
    deadline,
  };
}

// A difference of one cent on a $1 contract equals one percentage point.
// Compute at the same precision as the displayed quote to avoid phantom gaps.
export function yesGap(polyCents: number, entry: string): number | null {
  const input = entry.trim().replace(",", ".");
  if (!/^(?:\d{1,3}(?:\.\d{0,2})?|\.\d{1,2})$/.test(input)) return null;
  const kalshiCents = Number(input);
  if (kalshiCents > 100 || !Number.isFinite(polyCents) || polyCents < 0 || polyCents > 100) return null;
  return (Math.round(polyCents * 100) - Math.round(kalshiCents * 100)) / 100;
}
