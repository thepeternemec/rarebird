export type WireTarget = { symbol: string; ticker: string; token: string; condition: string };
export type WireQuote = { symbol: string; at: number; bid: number; ask: number };

type Frame = Record<string, unknown>;
const object = (value: unknown): value is Frame => value !== null && typeof value === "object" && !Array.isArray(value);
function decode(text: string): unknown {
  if (text.length > 512_000 || text === "PONG") return;
  try { return JSON.parse(text); } catch { return; }
}

const size = (n: unknown) => typeof n === "string" && /^\d{1,20}(?:\.\d{1,12})?$/.test(n) && Number(n) > 0;
const cents = (n: unknown) => typeof n === "string" && /^0\.\d{1,6}$/.test(n) ? Math.round(Number(n) * 1e6) / 1e4 : 0;

// Explicit clears prevent a broken or one-sided update leaving an old gap on screen.
function quote(symbol: string, stamp: unknown, bid = 0, ask = 0): WireQuote {
  const at = (typeof stamp === "number" || typeof stamp === "string") && /^[1-9]\d{12}$/.test(String(stamp)) ? Number(stamp) : 0;
  if (!at || !(bid > 0 && bid < ask && ask < 100)) return { symbol, at, bid: 0, ask: 0 };
  return { symbol, at, bid, ask };
}

export function parseKalshiTick(text: string, targets: readonly WireTarget[]): WireQuote[] {
  const frame = decode(text);
  if (!object(frame) || frame.type !== "ticker" || !object(frame.msg)) return [];
  const m = frame.msg;
  const target = targets.find(t => t.ticker === m.market_ticker);
  if (!target) return [];
  const bid = size(m.yes_bid_size_fp) ? cents(m.yes_bid_dollars) : 0;
  const ask = size(m.yes_ask_size_fp) ? cents(m.yes_ask_dollars) : 0;
  return [quote(target.symbol, m.ts_ms, bid, ask)];
}

function best(levels: unknown, bid: boolean) {
  if (!Array.isArray(levels) || !levels.length || levels.length > 1000) return 0;
  let value = bid ? 0 : 100;
  for (const level of levels) {
    if (!object(level) || !size(level.size)) return 0;
    const price = cents(level.price);
    if (!price) return 0;
    value = bid ? Math.max(value, price) : Math.min(value, price);
  }
  return value;
}

export function parsePolyTick(text: string, targets: readonly WireTarget[]): WireQuote[] {
  const data = decode(text);
  const quotes: WireQuote[] = [];
  for (const event of Array.isArray(data) ? data : [data]) {
    if (!object(event)) continue;
    const { market, timestamp, event_type: type } = event;
    if (type !== "book" && type !== "best_bid_ask" && type !== "price_change" && type !== "market_resolved") continue;
    const target = targets.find(t => t.condition === market);
    if (!target) continue;
    if (type === "market_resolved") {
      quotes.push(quote(target.symbol, timestamp));
    } else if (type === "price_change") {
      // Only consume the provider's absolute top of book. The changed level can be far from it.
      if (!Array.isArray(event.price_changes)) continue;
      for (const change of event.price_changes) {
        if (!object(change) || change.asset_id !== target.token) continue;
        quotes.push(quote(target.symbol, timestamp, cents(change.best_bid), cents(change.best_ask)));
      }
    } else if (event.asset_id === target.token) {
      quotes.push(type === "book"
        ? quote(target.symbol, timestamp, best(event.bids, true), best(event.asks, false))
        : quote(target.symbol, timestamp, cents(event.best_bid), cents(event.best_ask)));
    }
  }
  return quotes;
}
