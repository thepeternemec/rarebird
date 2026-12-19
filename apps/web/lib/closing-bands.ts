import { openPolymarketMarkets, POLYMARKET_SNAPSHOT_MS } from "./home-polymarket";
import { marketUrlSearch, polymarketSelectionKey } from "./market-workspace";
import type { PredictionMarket } from "./prediction-evidence";

export type ClosingBand = {
  ticker: string; lower: number; upper: number;
  lowerYes: number; upperYes: number; implied: number; bid: number; ask: number;
  endsAt: string; observedAt: string; expiresAt: string; lowerHref: string; upperHref: string;
};

const tickers = new Map([["Bitcoin", "BTC"], ["Ethereum", "ETH"], ["Solana", "SOL"]]);
const noon = new Intl.DateTimeFormat("en-US", {
  timeZone: "America/New_York", month: "long", day: "numeric", hour: "2-digit", hourCycle: "h23",
});
const quote = (n: number) => Number(n.toFixed(8));
const href = (id: string) => "/app/markets?" + marketUrlSearch({
  venue: "polymarket", contract: polymarketSelectionKey(id), side: 0, q: "",
}) + "#market-research";

// Deliberately allow only the known Binance fixing template. A high, touch,
// or different clock can resolve differently even when the titles look alike.
function matchesRule(row: PredictionMarket, ticker: string) {
  const pair = ticker + "/USDT", source = "https://www.binance.com/en/trade/" + ticker + "_USDT";
  const rule = `This market will resolve to "Yes" if the Binance 1 minute candle for ${pair} closing at 12:00 in the ET timezone (noon) on the date specified in the title has a final "Close" price higher than the price specified in the title. Otherwise, this market will resolve to "No".`;
  const detail = `The resolution source for this market is Binance, specifically the ${pair} "Close" prices currently available at ${source} with "1m" and "Candles" selected on the top bar. Please note that this market is about the price according to Binance ${pair}, not according to other exchanges or trading pairs. Price precision is determined by the number of decimal places in the source.`;
  const text = typeof row.description === "string" && row.description.trim().replace(/\s+/g, " ");
  return row.resolution_source === source && (text === rule || text === rule + " " + detail);
}

type Leg = { id: string; bid: number; ask: number; yes: number; terms: string };
function readLeg(row: PredictionMarket, ticker: string, now: number): Leg | null {
  if (!openPolymarketMarkets([row], now).length || row.outcomes.length !== 2 || !matchesRule(row, ticker)) return null;
  const [yes, no] = row.outcomes;
  const bid = row.best_bid, ask = row.best_ask;
  if (yes?.name !== "Yes" || no?.name !== "No" || Math.abs(yes.price + no.price - 1) > 1e-8 ||
      typeof bid !== "number" || typeof ask !== "number" || !(0 < bid && bid < ask && ask < 1) ||
      yes.price < bid || yes.price > ask) return null;
  return { id: row.id, bid, ask, yes: yes.price, terms: row.description! };
}

/** For the same fixing, P(close > L) − P(close > U) is the quoted weight
 * for L < close ≤ U. Price differences below are pre-fee book indications. */
export function closingBands(body: unknown, now: number): ClosingBand[] {
  const snapshot = body as { markets?: PredictionMarket[]; generated_at?: string; polymarket?: { status?: string; generated_at?: string } } | null;
  if (!Number.isFinite(now) || !Array.isArray(snapshot?.markets)) return [];
  if (snapshot.polymarket !== undefined && snapshot.polymarket?.status !== "ready") return [];
  const observedAt = snapshot.polymarket === undefined ? snapshot.generated_at : snapshot.polymarket.generated_at;
  if (typeof observedAt !== "string" || !observedAt.endsWith("Z")) return [];
  const observed = Date.parse(observedAt), deadline = observed + POLYMARKET_SNAPSHOT_MS;
  if (!Number.isFinite(observed) || now < observed || now >= deadline) return [];

  const groups = new Map<string, { ticker: string; endsAt: string; legs: Map<number, Leg | null> }>();
  const seen = new Map<string, { event: string; strike: number }>();
  for (const row of snapshot.markets) {
    if (typeof row?.question !== "string" || typeof row.id !== "string" || !/^[\w-]{1,140}$/.test(row.id) ||
        typeof row.end_date !== "string" || !/^\d{4}-\d\d-\d\dT1[67]:00:00(?:\.000)?Z$/.test(row.end_date)) continue;
    const match = /^Will the price of (\w+) be above \$([1-9]\d{0,2}(?:,\d{3})*) on ([A-Z][a-z]+) (\d{1,2})\?$/.exec(row.question);
    if (!match) continue;
    const [, name, amount, month, day] = match;
    const ticker = tickers.get(name), strike = Number(amount.replaceAll(",", ""));
    const ends = Date.parse(row.end_date);
    if (!ticker || !Number.isSafeInteger(strike) || !Number.isFinite(ends) || ends <= now) continue;
    const { month: localMonth, day: localDay, hour } = Object.fromEntries(noon.formatToParts(ends).map(p => [p.type, p.value]));
    const event = `${name.toLowerCase()}-above-on-${month.toLowerCase()}-${day}-${row.end_date.slice(0, 4)}`;
    if (row.event_slug !== event || hour !== "12" || month !== localMonth || day !== localDay) continue;

    if (!groups.has(event)) groups.set(event, { ticker, endsAt: row.end_date, legs: new Map() });
    const legs = groups.get(event)!.legs, leg = readLeg(row, ticker, now), duplicate = seen.get(row.id);
    // Keep an invalid or ambiguous strike as a break in the ladder.
    if (duplicate && (duplicate.event !== event || duplicate.strike !== strike)) {
      groups.get(duplicate.event)!.legs.set(duplicate.strike, null);
      legs.set(strike, null);
      continue;
    }
    seen.set(row.id, { event, strike });
    if (!legs.has(strike)) legs.set(strike, leg);
    else if (JSON.stringify(legs.get(strike)) !== JSON.stringify(leg)) legs.set(strike, null);
  }

  const result: ClosingBand[] = [];
  for (const { ticker, endsAt, legs } of groups.values()) {
    const ordered = [...legs.entries()].sort(([a], [b]) => a - b);
    for (let i = 1; i < ordered.length; i++) {
      const [lower, a] = ordered[i - 1]!, [upper, b] = ordered[i]!;
      if (!a || !b || a.terms !== b.terms) continue;
      const bid = quote(a.bid - b.ask), ask = quote(a.ask - b.bid);
      // Suppress overlapping books and combined uncertainty wider than four cents.
      if (bid <= 0 || ask >= 1 || bid >= ask || quote(ask - bid) > .04) continue;
      result.push({ ticker, lower, upper, lowerYes: a.yes, upperYes: b.yes, implied: quote(a.yes - b.yes),
        bid, ask, observedAt, endsAt, expiresAt: new Date(Math.min(Date.parse(endsAt), deadline)).toISOString(),
        lowerHref: href(a.id), upperHref: href(b.id) });
    }
  }
  return result.sort((a, b) => Date.parse(a.endsAt) - Date.parse(b.endsAt) || b.implied - a.implied || a.ticker.localeCompare(b.ticker));
}
