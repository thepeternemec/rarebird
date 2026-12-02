import { SEED_BEATS } from "@rarebird/contracts";
import { alpacaRead, parseStockQuote, readStockQuotes, stockFeedConfig } from "./stock-screener-provider.js";

const stocks = new Map(SEED_BEATS.filter(a => !a.asset || a.asset === "equity" || a.asset === "etf").map(a => [a.beat_id, a.ticker]));
export type ResearchStockQuote = { symbol: string; bid: number; ask: number; midpoint: number; observed_at: string };
export type ResearchStockPrice = {
  symbol: string; price: number; observed_at: string;
  kind: "trade" | "minute_close" | "daily_close" | "midpoint";
  change_percent: number | null;
};
export type ResearchStockQuotes = { source: "alpaca"; feed: "iex" | "sip"; coverage: string; fetched_at: string; quotes: Record<string, ResearchStockQuote>; prices?: Record<string, ResearchStockPrice> };
const object = (value: unknown): Record<string, unknown> => value && typeof value === "object" && !Array.isArray(value) ? value as Record<string, unknown> : {};
const day = new Intl.DateTimeFormat("en-CA", { timeZone: "America/New_York", year: "numeric", month: "2-digit", day: "2-digit" });
const tradingDate = (at: number) => day.format(new Date(at));
export function researchQuoteIds(raw: string) {
  const ids = [...new Set(raw.split(","))];
  if (!ids.length || ids.length > 100 || ids.some(id => !stocks.has(id))) throw new Error("invalid_stock_selection");
  return ids;
}
export async function researchStockQuotes(ids: string[], fetcher: typeof fetch = fetch, now = Date.now()): Promise<ResearchStockQuotes> {
  researchQuoteIds(ids.join(","));
  const symbols = ids.map(id => stocks.get(id)!);
  // Price display is independent of the regular-session detector. Snapshots retain
  // the last trade/bars even when a two-sided quote is no longer available.
  const snapshots: Record<string, unknown> = {};
  const config = stockFeedConfig();
  await Promise.all(Array.from({ length: Math.ceil(symbols.length / 50) }, async (_, index) => {
    const group = symbols.slice(index * 50, (index + 1) * 50);
    try {
      Object.assign(snapshots, await alpacaRead("/v2/stocks/snapshots?" + new URLSearchParams({ symbols: group.join(","), feed: config.feed }), false, fetcher));
    } catch {
      // Preserve the existing quote-only response if snapshots are unavailable.
      const readings = await readStockQuotes(group, fetcher);
      for (const symbol of group) {
        const q = readings[symbol];
        if (q) snapshots[symbol] = { latestQuote: { bp: q.bid, ap: q.ask, t: new Date(q.time).toISOString() } };
      }
    }
  }));
  const quotes: ResearchStockQuotes["quotes"] = {};
  const prices: Record<string, ResearchStockPrice> = {};
  const valid = (price: unknown, at: unknown) => typeof price === "number" && Number.isFinite(price) && price > 0
    && typeof at === "string" && Number.isFinite(Date.parse(at)) && Date.parse(at) <= now + 5000;
  ids.forEach((id, i) => {
    const symbol = symbols[i]!, snapshot = object(snapshots[symbol]);
    const q = parseStockQuote(snapshot.latestQuote);
    if (valid(q.bid, Number.isFinite(q.time) ? new Date(q.time).toISOString() : null) && Number.isFinite(q.ask) && q.ask >= q.bid) {
      quotes[id] = { symbol, bid: q.bid, ask: q.ask, midpoint: (q.bid + q.ask) / 2, observed_at: new Date(q.time).toISOString() };
    }
    const candidates = ([['latestTrade', 'p', 'trade'], ['minuteBar', 'c', 'minute_close'], ['dailyBar', 'c', 'daily_close']] as const)
      .flatMap(([key, field, kind]) => {
        const item = object(snapshot[key]);
        return valid(item[field], item.t) ? [{ symbol, price: item[field] as number, observed_at: item.t as string, kind, change_percent: null } satisfies ResearchStockPrice] : [];
      }).sort((a, b) => Date.parse(b.observed_at) - Date.parse(a.observed_at));
    const price: ResearchStockPrice | undefined = candidates[0] ?? (quotes[id] ? { symbol, price: quotes[id]!.midpoint, observed_at: quotes[id]!.observed_at, kind: "midpoint", change_percent: null } : undefined);
    if (!price) return;
    const previous = [snapshot.dailyBar, snapshot.prevDailyBar].map(object)
      .filter(bar => valid(bar.c, bar.t) && tradingDate(Date.parse(bar.t as string)) < tradingDate(Date.parse(price.observed_at)))
      .sort((a, b) => Date.parse(b.t as string) - Date.parse(a.t as string))[0];
    price.change_percent = previous ? (price.price / (previous.c as number) - 1) * 100 : null;
    prices[id] = price;
  });
  return { source: "alpaca", feed: config.feed, coverage: config.coverage, fetched_at: new Date(now).toISOString(), quotes, prices };
}
