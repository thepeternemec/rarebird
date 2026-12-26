import deploymentMode from "../../../../../deployment-mode.json";
import type { KalshiFeed, PredictionMarket } from "@/lib/prediction-evidence";
import { homePolymarketMarkets } from "@/lib/home-polymarket";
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
  if (typeof value === "string" && value.trim() !== "" && Number.isFinite(Number(value))) return Number(value);
  return null;
}
function bool(value: unknown): boolean | null { return typeof value === "boolean" ? value : null; }

async function polymarketMarkets(home: boolean, bucket: string, ids?: string[]) {
  try {
    // Each URL has one shared five-minute cache key. A cold visitor after an
    // idle period must not receive yesterday's quotes during revalidation.
    const url = ids ? GAMMA + "?closed=false&limit=" + ids.length + "&id=" + ids.join("&id=")
      : GAMMA + "?limit=200&closed=false&order=volume24hr&ascending=false";
    const read = ids ? (await import("@rarebird/api")).boundedFetch(fetch, AbortSignal.timeout(4500), 650_000) : fetch;
    const response = await read(url, { next: { revalidate: 300 }, signal: AbortSignal.timeout(15000),
      headers: { accept: "application/json", "x-rarebird-snapshot": bucket } });
    if (!response.ok) return null;
    // Next can replay a cached response. Keep its original observation time.
    const dated = Date.parse(response.headers?.get("date") ?? "");
    const raw = (await response.json()) as Record<string, unknown>[];
    if (!Array.isArray(raw) || (ids && raw.length > ids.length)) return null;
    const markets = raw.slice(0, 200).map(market => ({
      id: String(market.id ?? market.conditionId ?? ""),
      question: String(market.question ?? ""),
      slug: String(market.slug ?? ""),
      // Already included in this bounded Gamma response; no per-market lookups.
      event_slug: Array.isArray(market.events) ? market.events.find((event: { slug?: unknown }) => typeof event?.slug === "string" && event.slug.trim())?.slug ?? null : null,
      category: market.groupItemTitle ?? market.category ?? null,
      start_date: market.startDate ?? null,
      end_date: typeof market.endDate === "string" ? market.endDate : null,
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
      price_change_1h: num(market.oneHourPriceChange),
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
    })).filter(market => market.id && market.question && market.outcomes.length >= 2 && (!ids || ids.includes(market.id)));
    // A public landing page needs only eight ranked cards, not the workspace's
    // descriptions, token IDs, raw outcome arrays or historical price fields.
    const rows = home ? homePolymarketMarkets(markets, Date.now()).map(({
      id, question, slug, event_slug, end_date, volume_24h, price_change_1d, outcomes, active, closed, archived, accepting_orders,
    }) => ({ id, question, slug, event_slug, end_date, volume_24h, price_change_1d, outcomes, active, closed, archived, accepting_orders })) : markets;
    return {
      generated_at: new Date(Number.isFinite(dated) ? dated : Date.now()).toISOString(),
      source_dated: Number.isFinite(dated) && dated <= Date.now(),
      source: "Polymarket gamma public feed",
      source_url: url,
      count: rows.length,
      markets: rows,
    };
  } catch { return null; }
}

export async function GET(request: Request) {
  const params = new URL(request.url).searchParams;
  const requested = params.get("include");
  const home = params.get("view") === "home";
  const combined = requested === "hyperliquid" && process.env.RAREBIRD_HYPERLIQUID_UI === "true";
  const bucket = String(Math.floor(Date.now() / 300_000));
  const gamma = polymarketMarkets(home, bucket);
  const venueApi = !home && deploymentMode.kalshi && process.env.VERCEL_ENV === "production"
    ? await import("@rarebird/api") : null;
  const kalshiOn = venueApi?.kalshiEnabled() ?? false;
  if (!combined && !kalshiOn) {
    const body = await gamma;
    if (!body) return NextResponse.json({ error: "polymarket_unavailable" }, { status: 502 });
    const { source_dated, ...baseline } = body;
    return NextResponse.json(baseline, home ? { headers: { "Cache-Control": "public, max-age=0, s-maxage=60, must-revalidate" } } : undefined);
  }
  let targeted: ReturnType<typeof polymarketMarkets> | null = null;
  const minuteOn = kalshiOn && deploymentMode.minuteOdds && venueApi?.minuteOddsEnabled(deploymentMode);
  const minute = minuteOn && venueApi ? venueApi.readMinuteOdds().catch(() => null) : null;
  let hyperliquid: unknown = null;
  let kalshi: KalshiFeed = { status: "unavailable", markets: [], generated_at: null, valid_until: null };
  try {
    const api = venueApi ?? await import("@rarebird/api");
    const memory = await api.readMemory();
    if (kalshiOn) kalshi = api.pruneKalshi(memory.kalshi, Date.now()) ?? kalshi;
    if (kalshiOn && kalshi.markets.some(row => api.isTargetEvent(row.event_ticker))) {
      // Fixed IDs across visitors, even if a particular order book went quiet.
      targeted = polymarketMarkets(false, bucket, api.targetIds);
    }
    if (combined) hyperliquid = api.hyperliquidWorkspaceSnapshot(memory.hyperliquid, Date.now());
  } catch { hyperliquid = null; }
  const now = new Date().toISOString();
  if (!hyperliquid) hyperliquid = { version: 1, venue: "hyperliquid", status: "unavailable", generated_at: now, valid_until: now,
    source: { name: "Hyperliquid public info API", url: "https://api.hyperliquid.xyz/info", outcomes_url: "https://app.hyperliquid.xyz/outcomes", documentation_url: "https://hyperliquid.gitbook.io/hyperliquid-docs/for-developers/api/info-endpoint", read_only: true },
    notes: ["No fresh Hyperliquid observations are available. No provider was called by this read."], coverage: { scope: "Bounded read-only preview", bounded: true, contracts: 0, contexts: 0 }, perps: [], contracts: [], diagnostics: { requests: 0, bytes: 0, duration_ms: 0, dropped_rows: 0 } };
  const [main, extra, odds] = await Promise.all([gamma, targeted, minute]);
  const clock = Date.now();
  // Keep the crypto clock independent of the news/long-duration snapshot, even during an outage.
  if (minuteOn) {
    const crypto = odds?.crypto.filter(q => Date.parse(q.valid_until) > clock) ?? [];
    kalshi = { ...kalshi, crypto_minute: true, crypto_stream: venueApi?.streamEnabled(deploymentMode),
      crypto_generated_at: odds?.generated_at ?? null, crypto };
  } else if (deploymentMode.minuteOdds && kalshi.crypto) {
    delete kalshi.crypto;
  }
  const fresh = (page: typeof main) => page?.source_dated && clock - Date.parse(page.generated_at) < 300_000;
  const supplement = fresh(extra) && extra?.markets.length ? extra : null;
  const polymarket = supplement && !fresh(main) ? supplement : main;
  const additions = supplement && polymarket !== supplement ? supplement : null;
  // Conservative expiry for the combined board. Each pair keeps its exact source time.
  const generated = additions && polymarket && additions.generated_at < polymarket.generated_at
    ? additions.generated_at : polymarket?.generated_at;
  const notes: string[] = [];
  if (!polymarket) notes.push("Gamma was unavailable. No Polymarket rows are fabricated.");
  else if (targeted && !supplement) notes.push("Targeted Polymarket quotes unavailable.");
  else if (polymarket === supplement) notes.push("Only targeted Polymarket quotes are available.");

  const venue = hyperliquid as { status: string; valid_until: string; notes?: string[] };
  const sources = {
    polymarket: { status: polymarket ? "ready" : "unavailable", source: "Polymarket gamma public feed",
      generated_at: generated ?? null, notes },
    ...(kalshiOn ? { kalshi: { status: kalshi.status, source: "Kalshi", generated_at: kalshi.generated_at } } : {}),
    ...(combined ? { hyperliquid: { status: venue.status, source: "Hyperliquid public info API",
      generated_at: (hyperliquid as { generated_at?: string }).generated_at ?? null, notes: venue.notes ?? [] } } : {}),
  };
  const hasKalshi = kalshiOn && ((kalshi.status === "partial" && kalshi.markets.length > 0) || !!kalshi.crypto?.length);
  if (!polymarket && venue.status === "unavailable" && !hasKalshi) return NextResponse.json({ error: "markets_unavailable", sources }, { status: 502 });
  let markets: Array<{ id: string }> = polymarket?.markets ?? [];
  if (hasKalshi && kalshi.markets.length && polymarket?.source_dated) {
    const { joinMarketPages } = await import("@/lib/kalshi-match");
    markets = joinMarketPages(polymarket.markets as PredictionMarket[], polymarket.generated_at,
      additions ? additions.markets as PredictionMarket[] : [], additions?.generated_at,
      kalshi.markets, clock, polymarket === supplement);
  }
  const ttl = Math.max(0, Math.min(home ? 60 : 30,
    minuteOn ? Math.floor((60_000 - clock % 60_000) / 1000) : 60,
    venue.status !== "unavailable" ? Math.floor((Date.parse(venue.valid_until) - clock) / 1000) : home || hasKalshi ? 30 : 0,
    ...(hasKalshi ? kalshi.markets.map(row => Math.floor((Date.parse(row.valid_until) - clock) / 1000)) : []),
    ...(kalshi.crypto ?? []).map(row => Math.floor((Date.parse(row.valid_until) - clock) / 1000)),
    hasKalshi && generated ? Math.floor((Date.parse(generated) + 300_000 - clock) / 1000) : 60));
  const headers = { "Cache-Control": ttl ? `public, max-age=0, s-maxage=${ttl}, must-revalidate` : "no-store" };
  return NextResponse.json({
    generated_at: generated ?? now, source: polymarket?.source ?? "Polymarket gamma public feed",
    source_url: polymarket?.source_url ?? GAMMA, count: markets.length, markets,
    polymarket: sources.polymarket, ...(combined ? { hyperliquid } : {}), ...(kalshiOn ? { kalshi } : {}), sources,
  }, { headers });
}
