import { z } from "zod";
import { assets, conditionId, directionMatches, names, pair, readPolymarketBook, tokenId } from "./polymarket-pairs.js";

const interval = 15 * 60_000, lifetime = 90_000;
const iso = (ms: number) => new Date(ms).toISOString();
const instant = z.string().datetime();
const cents = z.number().finite().gt(0).lt(100);
export const CryptoQuoteSchema = z.object({
  symbol: z.enum(assets), open_time: instant, close_time: instant, observed_at: instant, valid_until: instant,
  kalshi_bid: cents, kalshi_ask: cents, poly_bid: cents, poly_ask: cents,
  kalshi_href: z.string().max(350).startsWith("https://kalshi.com/markets/"),
  poly_href: z.string().max(120).startsWith("https://polymarket.com/event/"),
}).refine(row => row.kalshi_bid < row.kalshi_ask && row.poly_bid < row.poly_ask);
export type CryptoQuote = z.infer<typeof CryptoQuoteSchema>;
type Book = { ticker: string; observed_at: string; yes_bid: number; yes_ask: number; href: string };
type Target = ReturnType<typeof cryptoTargets>[number];

export function currentCryptoQuote(row: CryptoQuote, now: number) {
  const start = Date.parse(row.open_time), end = Date.parse(row.close_time), at = Date.parse(row.observed_at);
  return start % interval === 0 && end - start === interval && start <= at && at <= now
    && now < Math.min(end, at + lifetime, Date.parse(row.valid_until));
}

const eastern = new Intl.DateTimeFormat("en-US", { timeZone: "America/New_York",
  year: "numeric", month: "long", day: "numeric", hour: "2-digit", minute: "2-digit",
  hourCycle: "h23", timeZoneName: "short" });

function localTime(at: number) {
  const parts = Object.fromEntries(eastern.formatToParts(at).map(p => [p.type, p.value]));
  const { year, month, day, hour, minute, timeZoneName } = parts;
  const h = Number(hour), short = month!.slice(0, 3);
  const label = `${h % 12 || 12}:${minute} ${h < 12 ? "AM" : "PM"} ${timeZoneName} on `;
  return {
    code: year!.slice(-2) + short.toUpperCase() + day!.padStart(2, "0") + hour + minute,
    minute, open: label + month + " " + day + ", " + year, close: label + short + " " + day + ", " + year,
  };
}

// Gamma identifies a quarter by UTC start seconds. Kalshi identifies it by the Eastern close.
export function cryptoTargets(now: number) {
  const start = Math.floor(now / interval) * interval, end = start + interval;
  const from = localTime(start), to = localTime(end);
  return assets.map(symbol => {
    const id = "KX" + symbol + "15M", event = id + "-" + to.code;
    const index = symbol === "BTC" ? "BRTI" : symbol + "USDRTI";
    const average = "the simple average of the sixty seconds of CF Benchmarks' " + index + " before ";
    return {
      symbol, start, end, id, event, ticker: event + "-" + to.minute,
      path: names[symbol].toLowerCase() + "-price-up-down",
      slug: symbol.toLowerCase() + "-updown-15m-" + start / 1000,
      rule: "If " + average + to.close + " is at least " + average + from.open + ", then the market resolves to Yes.",
    };
  });
}

const secondary = "Not all cryptocurrency price data is the same. While checking a source like Google or Coinbase may help guide your decision, the price used to determine this market is based on CF Benchmarks' corresponding Real Time Index (RTI). At the last minute before expiration, 60 RTI prices are collected. The official and final value is the average of these prices, rounded to the nearest ";
export function directionRule(m: Record<string, unknown>, target: Target) {
  return m.event_ticker === target.event && m.title === target.symbol + " price up in next 15 mins?"
    && m.strike_type === "greater_or_equal" && m.rules_primary === target.rule
    && typeof m.rules_secondary === "string" && m.rules_secondary.startsWith(secondary)
    && /^[1-9] decimal places\.$/.test(m.rules_secondary.slice(secondary.length))
    && Date.parse(String(m.open_time)) === target.start && Date.parse(String(m.close_time)) === target.end;
}

// Gamma identifies the contracts. Its cached displayed prices never enter the comparison.
const contract = z.object({ symbol: z.enum(assets), token: tokenId, condition: conditionId });
export const DirectionCatalog = z.object({
  start: z.number().int().nonnegative(),
  contracts: z.array(contract).min(1).max(assets.length),
}).refine(({ contracts }) => contracts.every(c => contracts.filter(x =>
  x.symbol === c.symbol || x.token === c.token || x.condition === c.condition).length === 1));
export type DirectionCatalog = z.infer<typeof DirectionCatalog>;

export const uncachedOdds = { cache: "no-store" as const, headers: { accept: "application/json", "cache-control": "no-cache" } };
export async function gammaDirections(targets: Target[], read: typeof fetch, clock: () => number) {
  const url = new URL("https://gamma-api.polymarket.com/markets");
  url.searchParams.set("closed", "false");
  url.searchParams.set("limit", String(targets.length));
  for (const t of targets) url.searchParams.append("slug", t.slug);
  const response = await read(url.href, uncachedOdds);
  if (!response.ok) { await response.body?.cancel(); return; }
  const at = Date.parse(response.headers.get("date") ?? ""), now = clock();
  const body: unknown = await response.json();
  const { start, end } = targets[0]!;
  if (!Array.isArray(body) || body.length > targets.length || !(start <= at && at <= now && now < end)) return;
  const contracts = [];
  for (const t of targets) {
    const matches = body.filter(m => m?.slug === t.slug);
    const p = matches[0];
    if (!p || matches.length !== 1 || p.active !== true || p.closed !== false || p.archived !== false
      || p.acceptingOrders !== true || p.enableOrderBook !== true || p.negRisk !== false
      || !Array.isArray(p.events) || p.events.length !== 1 || p.events[0]?.slug !== t.slug
      || !directionMatches(p, { ticker: t.symbol, name: names[t.symbol], period: "15m", start: t.start, end: t.end })) continue;
    const [up, down] = pair(p.outcomes);
    const [token, other] = pair(p.positionIds ?? p.clobTokenIds);
    if (up !== "Up" || down !== "Down" || token === other || !tokenId.safeParse(other).success) continue;
    if (p.positionIds != null && p.clobTokenIds != null) {
      const [a, b] = pair(p.clobTokenIds);
      if (a !== token || b !== other) continue;
    }
    const result = contract.safeParse({ symbol: t.symbol, condition: p.conditionId, token });
    if (result.success) contracts.push(result.data);
  }
  return DirectionCatalog.safeParse({ start, contracts }).data;
}

export async function directionBooks(catalog: DirectionCatalog, read: typeof fetch) {
  const response = await read("https://clob.polymarket.com/books", {
    ...uncachedOdds, method: "POST",
    headers: { "content-type": "application/json", "cache-control": "no-cache" },
    body: JSON.stringify(catalog.contracts.map(c => ({ token_id: c.token }))),
  });
  if (!response.ok) { await response.body?.cancel(); return []; }
  const body: unknown = await response.json();
  return Array.isArray(body) && body.length <= catalog.contracts.length ? body : [];
}

// The two venues use different fixings. Compare fresh two-sided quotes for the same quarter only.
export function pairDirections(targets: Target[], kalshi: Book[], catalog: DirectionCatalog, books: unknown[],
  now: number): CryptoQuote[] {
  const rows: CryptoQuote[] = [];
  for (const t of targets) {
    const k = kalshi.find(m => m.ticker === t.ticker);
    const contract = catalog.contracts.find(c => c.symbol === t.symbol);
    if (!k || !contract || catalog.start !== t.start) continue;
    const p = readPolymarketBook(contract, books);
    if (!p) continue;
    const kalshiAt = Date.parse(k.observed_at), at = Math.min(kalshiAt, p.at);
    if (!(at >= t.start && Math.max(kalshiAt, p.at) <= now && now - at <= 30_000)) continue;
    const row = CryptoQuoteSchema.safeParse({
      symbol: t.symbol, open_time: iso(t.start), close_time: iso(t.end),
      observed_at: iso(at), valid_until: iso(Math.min(t.end, at + lifetime)),
      kalshi_bid: k.yes_bid, kalshi_ask: k.yes_ask,
      poly_bid: Math.round(p.bid * 1_000_000) / 10_000, poly_ask: Math.round(p.ask * 1_000_000) / 10_000,
      kalshi_href: k.href, poly_href: "https://polymarket.com/event/" + t.slug,
    });
    if (row.success && currentCryptoQuote(row.data, now)) rows.push(row.data);
  }
  return rows;
}
