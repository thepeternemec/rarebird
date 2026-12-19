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

export const POLYMARKET_SOURCE_MS = 10 * 60_000;
export type HourlyStrike = {
  ticker: string; id: string; strike: number; endsAt: string; observedAt: string;
  yes: number; changePp: number; bid: number; ask: number; href: string;
};

type GammaMarket = PredictionMarket & { updated_at?: string | null; price_change_1h?: number | null };
type Leg = {
  id: string; bid: number; ask: number; yes: number; terms: string;
  observedAt: string; deadline: number; change: number | null;
};
type Ladder = { ticker: string; endsAt: string; legs: Map<number, Leg | null> };

function readLeg(row: GammaMarket, ticker: string, now: number, fetchedAt: string, hourly: boolean): Leg | null {
  // Gamma's fetch time may be much later than the underlying quote. Legacy
  // band snapshots can omit the source field; an hourly comparison cannot.
  const observedAt = row.updated_at === undefined && !hourly ? fetchedAt : row.updated_at;
  if (typeof observedAt !== "string" || !/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d+)?Z$/.test(observedAt)) return null;
  const observed = Date.parse(observedAt), fetched = Date.parse(fetchedAt);
  const deadline = Math.min(fetched + POLYMARKET_SNAPSHOT_MS, observed + POLYMARKET_SOURCE_MS);
  if (!Number.isFinite(observed) || observed > fetched || now >= deadline) return null;
  if (!openPolymarketMarkets([row], now).length || row.outcomes.length !== 2 || !matchesRule(row, ticker)) return null;
  const [yes, no] = row.outcomes;
  const bid = row.best_bid, ask = row.best_ask;
  if (yes?.name !== "Yes" || no?.name !== "No" || Math.abs(yes.price + no.price - 1) > 1e-8 ||
      typeof bid !== "number" || typeof ask !== "number" || !(0 < bid && bid < ask && ask < 1) ||
      yes.price < bid || yes.price > ask) return null;
  return { id: row.id, bid, ask, yes: yes.price, terms: row.description!, observedAt, deadline, change: row.price_change_1h ?? null };
}

function strikeGroups(body: unknown, now: number, hourly: boolean): Ladder[] {
  const snapshot = body as { markets?: GammaMarket[]; generated_at?: string; polymarket?: { status?: string; generated_at?: string } } | null;
  if (!Number.isFinite(now) || !Array.isArray(snapshot?.markets)) return [];
  if (snapshot.polymarket !== undefined && snapshot.polymarket?.status !== "ready") return [];
  const observedAt = snapshot.polymarket === undefined ? snapshot.generated_at : snapshot.polymarket.generated_at;
  if (typeof observedAt !== "string" || !observedAt.endsWith("Z")) return [];
  const observed = Date.parse(observedAt), deadline = observed + POLYMARKET_SNAPSHOT_MS;
  if (!Number.isFinite(observed) || now < observed || now >= deadline) return [];

  const groups = new Map<string, Ladder>();
  const counts = new Map<string, number>();
  if (hourly) for (const row of snapshot.markets) {
    if (row?.id) counts.set(row.id, (counts.get(row.id) ?? 0) + 1);
  }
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
    const legs = groups.get(event)!.legs;
    if (hourly && (counts.get(row.id) !== 1 || legs.has(strike))) {
      legs.set(strike, null);
      continue;
    }
    const leg = readLeg(row, ticker, now, observedAt, hourly), duplicate = seen.get(row.id);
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

  return [...groups.values()];
}

/** A single verified contract suffices. Prices are in cents, changes in
 * percentage points. Missing hourly changes are never inferred from daily data. */
export function hourlyStrikes(body: unknown, now: number): HourlyStrike[] {
  return changes(strikeGroups(body, now, true));
}

function changes(groups: Ladder[]): HourlyStrike[] {
  const result: HourlyStrike[] = [];
  for (const { ticker, endsAt, legs } of groups) {
    for (const [strike, leg] of legs) {
      if (!leg || typeof leg.change !== "number" || !Number.isFinite(leg.change)) continue;
      const previous = quote(leg.yes - leg.change);
      if (previous < 0 || previous > 1) continue;
      result.push({ ticker, id: leg.id, strike, endsAt, observedAt: leg.observedAt, yes: quote(100 * leg.yes),
        changePp: quote(100 * leg.change), bid: quote(100 * leg.bid), ask: quote(100 * leg.ask), href: href(leg.id) });
    }
  }
  return result.sort((a, b) => Date.parse(a.endsAt) - Date.parse(b.endsAt) || Math.abs(b.changePp) - Math.abs(a.changePp));
}

/** For the same fixing, P(close > L) − P(close > U) is the quoted weight
 * for L < close ≤ U. Price differences below are pre-fee book indications. */
export function closingBands(body: unknown, now: number): ClosingBand[] {
  return ranges(strikeGroups(body, now, false)).map(row => row.band);
}

function ranges(groups: Ladder[]) {
  const result: { band: ClosingBand; low: Leg; high: Leg }[] = [];
  for (const { ticker, endsAt, legs } of groups) {
    const ordered = [...legs.entries()].sort(([a], [b]) => a - b);
    for (let i = 1; i < ordered.length; i++) {
      const [lower, a] = ordered[i - 1]!, [upper, b] = ordered[i]!;
      if (!a || !b || a.terms !== b.terms) continue;
      const bid = quote(a.bid - b.ask), ask = quote(a.ask - b.bid);
      // Suppress overlapping books and combined uncertainty wider than four cents.
      if (bid <= 0 || ask >= 1 || bid >= ask || quote(ask - bid) > .04) continue;
      result.push({ low: a, high: b, band: { ticker, lower, upper, lowerYes: a.yes, upperYes: b.yes, implied: quote(a.yes - b.yes),
        bid, ask, observedAt: Date.parse(a.observedAt) <= Date.parse(b.observedAt) ? a.observedAt : b.observedAt,
        endsAt, expiresAt: new Date(Math.min(Date.parse(endsAt), a.deadline, b.deadline)).toISOString(),
        lowerHref: href(a.id), upperHref: href(b.id) } });
    }
  }
  return result.sort(({band:a}, {band:b}) => Date.parse(a.endsAt) - Date.parse(b.endsAt) || b.implied - a.implied || a.ticker.localeCompare(b.ticker));
}

// Validate the full ladder once. A missing hourly change does not erase
// the information in two current books with exactly the same fixing rules.
export function reactionMarkets(body: unknown, now: number) {
  const groups = strikeGroups(body, now, true);
  return { hourly: changes(groups), ranges: ranges(groups) };
}
