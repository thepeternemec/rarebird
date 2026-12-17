import { NextResponse } from "next/server";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const GAMMA = "https://gamma-api.polymarket.com/markets";

function parseOutcomes(market: Record<string, unknown>): { name: string; price: number }[] {
  const names = parseJsonArray(market.outcomes);
  const prices = parseJsonArray(market.outcomePrices);
  if (!names.length || names.length !== prices.length) return [];
  const values = prices.map(num);
  if (values.some(value => value === null || value < 0 || value > 1)) return [];
  return names.map((name, index) => ({ name: String(name), price: values[index]! }));
}
function parseJsonArray(value: unknown): unknown[] {
  if (Array.isArray(value)) return value;
  if (typeof value === "string") { try { const parsed = JSON.parse(value); return Array.isArray(parsed) ? parsed : []; } catch { return []; } }
  return [];
}
function num(value: unknown): number | null {
  if (typeof value === "number" && Number.isFinite(value)) return value;
  if (typeof value === "string" && value !== "" && Number.isFinite(Number(value))) return Number(value);
  return null;
}
function bool(value: unknown): boolean | null { return typeof value === "boolean" ? value : null; }

export async function GET() {
  try {
    // One shared cached read, not one provider search per asset or visitor.
    const url = `${GAMMA}?limit=200&closed=false&order=volume24hr&ascending=false`;
    const response = await fetch(url, { next: { revalidate: 300 }, signal: AbortSignal.timeout(15000), headers: { accept: "application/json" } });
    if (!response.ok) return NextResponse.json({ error: "polymarket_unavailable" }, { status: 502 });
    const raw = (await response.json()) as Record<string, unknown>[];
    const markets = raw.slice(0, 200).map(market => ({
      id: String(market.id ?? market.conditionId ?? ""),
      question: String(market.question ?? ""),
      slug: String(market.slug ?? ""),
      // Already included in this bounded Gamma response; no per-market lookups.
      event_slug: Array.isArray(market.events) ? market.events.find((event: { slug?: unknown }) => typeof event?.slug === "string" && event.slug.trim())?.slug ?? null : null,
      category: market.groupItemTitle ?? market.category ?? null,
      start_date: market.startDate ?? null,
      end_date: market.endDate ?? null,
      resolution_source: market.resolutionSource ?? null,
      volume_24h: num(market.volume24hr ?? market.volume),
      volume: num(market.volume),
      volume_1w: num(market.volume1wk),
      volume_1mo: num(market.volume1mo),
      liquidity: num(market.liquidity),
      spread: num(market.spread),
      best_bid: num(market.bestBid),
      best_ask: num(market.bestAsk),
      last_price: num(market.lastTradePrice),
      price_change_1d: num(market.oneDayPriceChange),
      price_change_1w: num(market.oneWeekPriceChange),
      price_change_1mo: num(market.oneMonthPriceChange),
      price_change_1y: num(market.oneYearPriceChange),
      active: bool(market.active),
      closed: bool(market.closed),
      archived: bool(market.archived),
      accepting_orders: bool(market.acceptingOrders),
      neg_risk: bool(market.negRisk),
      condition_id: market.conditionId ?? null,
      question_id: market.questionID ?? null,
      clob_token_ids: parseJsonArray(market.clobTokenIds),
      description: typeof market.description === "string" ? market.description : null,
      outcomes: parseOutcomes(market),
      raw_outcomes: market.outcomes ?? null,
      raw_outcome_prices: market.outcomePrices ?? null,
      created_at: market.createdAt ?? null,
      updated_at: market.updatedAt ?? null,
    })).filter(market => market.id && market.question && market.outcomes.length >= 2);
    return NextResponse.json({
      generated_at: new Date().toISOString(),
      source: "Polymarket gamma public feed",
      source_url: url,
      count: markets.length,
      markets,
    });
  } catch {
    return NextResponse.json({ error: "polymarket_unavailable" }, { status: 502 });
  }
}
