import { NextResponse } from "next/server";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const GAMMA = "https://gamma-api.polymarket.com/markets";

function parseOutcomes(market: Record<string, unknown>): { name: string; price: number }[] {
  const names = parseJsonArray(market.outcomes);
  const prices = parseJsonArray(market.outcomePrices);
  return names.map((name, index) => ({ name: String(name), price: Number(prices[index] ?? 0) || 0 }));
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

export async function GET() {
  try {
    const url = `${GAMMA}?limit=60&closed=false&order=volume24hr&ascending=false`;
    const response = await fetch(url, { next: { revalidate: 300 }, signal: AbortSignal.timeout(15000), headers: { accept: "application/json" } });
    if (!response.ok) return NextResponse.json({ error: "polymarket_unavailable" }, { status: 502 });
    const raw = (await response.json()) as Record<string, unknown>[];
    const markets = raw.slice(0, 60).map(market => ({
      id: String(market.id ?? market.conditionId ?? ""),
      question: String(market.question ?? ""),
      slug: String(market.slug ?? ""),
      category: market.groupItemTitle ?? market.category ?? null,
      end_date: market.endDate ?? null,
      resolution_source: market.resolutionSource ?? null,
      volume_24h: num(market.volume24hr ?? market.volume),
      liquidity: num(market.liquidity),
      best_bid: num(market.bestBid),
      best_ask: num(market.bestAsk),
      last_price: num(market.lastTradePrice),
      price_change_1d: num(market.oneDayPriceChange),
      price_change_1w: num(market.oneWeekPriceChange),
      description: typeof market.description === "string" ? market.description.slice(0, 600) : null,
      outcomes: parseOutcomes(market),
    })).filter(market => market.id && market.question && market.outcomes.length >= 2);
    return NextResponse.json({ generated_at: new Date().toISOString(), source: "Polymarket gamma public feed", count: markets.length, markets });
  } catch {
    return NextResponse.json({ error: "polymarket_unavailable" }, { status: 502 });
  }
}
