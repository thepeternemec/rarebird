import { comparisonQuote } from "./compare-odds";
import { POLYMARKET_SNAPSHOT_MS } from "./home-polymarket";
import type { PredictionMarket } from "./prediction-evidence";

/** Both prices are offers to buy the same side. Quotes are snapshots, before fees and depth. */
export function pairedOdds(market: PredictionMarket, observedAt: string, now: number) {
  const kalshi = market.kalshi_match;
  if (!kalshi || !/^https:\/\/(?:www\.)?kalshi\.com\//i.test(kalshi.href)) return null;
  const polyObservedAt = market.poly_observed_at ?? observedAt;
  const quote = comparisonQuote(market, polyObservedAt, now);
  const taken = Date.parse(kalshi.observed_at);
  if (!quote || !(taken <= now) || Math.abs(Date.parse(polyObservedAt) - taken) > POLYMARKET_SNAPSHOT_MS) return null;
  // Gamma's per-market update may predate the HTTP response, even on a cache miss.
  const updated = market.updated_at === undefined ? Date.parse(polyObservedAt) : Date.parse(market.updated_at ?? "");
  if (!(updated <= now)) return null;
  const deadline = Math.min(quote.deadline, updated + 10 * 60_000, Date.parse(kalshi.valid_until), Date.parse(kalshi.close_time), taken + 12 * 60_000);
  const ask = market.best_ask, bid = market.best_bid;
  if (!(now < deadline) || typeof ask !== "number" || typeof bid !== "number" || !(bid > 0 && bid < ask && ask < 1)
    || !Number.isFinite(kalshi.yes_bid) || !Number.isFinite(kalshi.yes_ask)
    || !(0 < kalshi.yes_bid && kalshi.yes_bid < kalshi.yes_ask && kalshi.yes_ask < 100)) return null;
  const polyAsk = Math.round(ask * 10_000) / 100, polyBid = Math.round(bid * 10_000) / 100;
  const kalshiAsk = kalshi.yes_ask, kalshiBid = kalshi.yes_bid;
  if (!(polyBid > 0 && polyBid < polyAsk && polyAsk < 100)) return null;
  return { kalshi, polyObservedAt, polyAsk, polyBid, kalshiAsk, kalshiBid,
    gap: (Math.round(polyAsk * 100) - Math.round(kalshiAsk * 100)) / 100, deadline, ruleNote: market.kalshi_rule_note ?? null };
}
