import { Hono } from "hono";
import { bodyLimit } from "hono/body-limit";
import { z } from "zod";
import { CORE_ROUTES, CORE_TOOLS, SEED_BEATS, CRYPTO_CATALOG_PRICES, STOCK_SCREENER_POLICY, type StockScreenerFeed, type CryptoMarketsPayload } from "@rarebird/contracts";
import { readMemory } from "./lib/blob-memory.js";
import { pruneMemory, RETENTION_MS, REFRESH_MS, iso } from "./lib/memory.js";
import { NewsError } from "./lib/env.js";
import { searchAssets, callCoreTool, attentionFor, assetFeed, eventFlow, feedFor, quoteFresh, typeSafeData } from "./lib/read-model.js";
import { mcpResponse } from "./lib/mcp.js";
import { createDiscoveryShare } from "./lib/discovery-shares.js";
import { snapshotStatus } from "./lib/status.js";
export type { SnapshotStatus } from "./lib/status.js";
export { readSharedDiscovery } from "./lib/discovery-shares.js";
export { receiveAgentReach } from "./lib/agent-reach.js";
export { runRefresh } from "./lib/refresh.js";
export { storageFailure } from "./lib/blob-memory.js";
export { startDemoRun, demoRunStatus } from "./lib/demo-run.js";
export { evaluateTypeSafeTyped, TYPESAFE_MODEL } from "./lib/typesafe.js";
export type { TypeSafeTypedInput, TypeSafeTypedResult } from "./lib/typesafe.js";
export type { TypeSafeUsageLedger, TypeSafeUsageScope } from "./lib/typesafe-usage.js";
export { VercelObjectStore } from "./lib/blob-memory.js";
export { readMemory } from "./lib/blob-memory.js";
export { kalshiEnabled, pruneKalshi, type KalshiSnapshot } from "./lib/kalshi.js";
export { OddsRelay } from "./lib/odds-stream.js";
export { minuteOddsEnabled, readMinuteOdds, runMinuteOdds, streamEnabled } from "./lib/minute-odds.js";
export { hyperliquidWorkspaceSnapshot, HYPERLIQUID_INFO_URL, HYPERLIQUID_OUTCOMES_URL, type HyperliquidWorkspaceSnapshot, type HyperliquidWorkspaceContract, type HyperliquidPublicPerp } from "./lib/hyperliquid.js";
export { judgeMarketNews, type MarketJudgeInput } from "./lib/markets-judge.js";
export { openPrediction, buildPredictionOpeningJevInput, readPredictionOpeningJev, requireOpeningGatewayCredits, PREDICTION_OPENING_JEV_MODEL, PREDICTION_OPENING_ASTRA_MODEL, type OpeningSubject, type OpenedPrediction, type OpeningJevReading } from "./lib/prediction-opening.js";
export type { ResearchStockQuotes, ResearchStockQuote, ResearchStockPrice } from "./lib/stock-research-quotes.js";

export function createApi(reader: typeof readMemory = readMemory) {
const app = new Hono();
app.use("*", bodyLimit({ maxSize: 16384 }));
app.onError((error, c) => {
  c.header("Cache-Control", "no-store");
  if (error instanceof NewsError) return c.json({ error: { code: error.code, message: error.message } }, error.status as 400);
  if (error instanceof z.ZodError) return c.json({ error: { code: "invalid_request", message: "Check the operation’s fields, bounds and cursor." } }, 400);
  return c.json({ error: { code: "snapshot_unavailable", message: "Saved evidence is temporarily unavailable. No provider or model was called." } }, 503);
});
app.get("/", c => c.json({ name: "Rarebird", architecture: "vercel-rolling-snapshots-v1", memory_hours: 12, operations: CORE_ROUTES }));
app.get("/health", c => c.json({ status: "ok", database: "none" }));
app.get("/status", async c => {
  c.header("Cache-Control", "public, max-age=0, s-maxage=30");
  return c.json(snapshotStatus(await reader(), Date.now()));
});
app.get("/v2/tools", c => c.json({ tools: CORE_TOOLS }));
app.get("/v2/topics", c => {
  const { q = "", limit = "6", asset, view: _view } = c.req.query();
  const result = searchAssets({ query: q, limit: Math.min(20, Number(limit)), ...(asset ? { asset_type: asset } : {}) });
  c.header("Cache-Control", "public, max-age=60, s-maxage=3600"); return c.json({ topics: result.items, total: result.total });
});
for (const route of CORE_ROUTES) app.on(route.method, route.path, async c => {
  c.header("Cache-Control", "no-store");
  return c.json(await callCoreTool(route.tool, route.method === "POST" ? await c.req.json() : c.req.query(), reader));
});
app.all("/mcp", async c => { c.header("Cache-Control", "no-store"); return mcpResponse(c.req.raw, reader); });
app.post("/v2/research", async c => { c.header("Cache-Control", "no-store"); return c.json(await callCoreTool("rarebird_research", await c.req.json(), reader)); });
app.post("/shares", async c => {
  c.header("Cache-Control", "no-store");
  const origin = c.req.header("origin"), host = c.req.header("host") ?? new URL(c.req.url).host;
  let allowed = false; try { const url = new URL(origin ?? ""); allowed = url.origin === origin && url.host === host && ["https:", "http:"].includes(url.protocol); } catch {}
  if (!allowed) return c.json({ error: { message: "Share from the Rarebird website." } }, 403);
  const shared = await createDiscoveryShare(await c.req.json());
  return c.json({ id: shared.id, path: `/discoveries/${shared.id}`, retained_until: shared.retained_until });
});

/** Read-only adapters for the existing stock/crypto workspace. No retired SQL engines are mounted. */
app.get("/v2/:endpoint{.+}", async c => {
  const saved = await reader(), now = Date.now(), memory = pruneMemory(saved, now), input = c.req.query(), path = c.req.param("endpoint"), id = input.beat_id;
  if (id && !SEED_BEATS.some(b => b.beat_id === id)) throw new NewsError("not_found", "Unknown asset identity.", 404);
  const deadlines = [now + 30_000, ...memory.reports.map(r => Date.parse(r.published_at) + RETENTION_MS), ...Object.values(memory.quotes).map(q => Date.parse(q.collected_at) + RETENTION_MS), ...memory.assessments.map(a => Date.parse(a.expires_at)).filter(at => at > now)];
  const ttl = Math.max(0, Math.min(30, Math.floor((Math.min(...deadlines) - now) / 1000)));
  c.header("Cache-Control", ttl ? `public, max-age=0, s-maxage=${ttl}` : "no-store");
  if (path === "attention") {
    const attention = attentionFor(memory, input, now, { workspace: true });
    const remaining = Math.min(ttl, ...(attention.movements ?? []).map(row => Math.floor((Date.parse(row.expires_at) - now) / 1000)));
    c.header("Cache-Control", remaining > 0 ? `public, max-age=0, s-maxage=${remaining}` : "no-store");
    return c.json(attention);
  }
  if (path === "asset-engine/feed" && id) return c.json(assetFeed(memory, id, now));
  if (path === "events") return c.json(eventFlow(memory, id, now));
  if (path === "typesafe-data") { c.header("Cache-Control", "no-store"); return c.json(typeSafeData(memory, id, now)); }
  if (path === "news" && id) {
    const page = feedFor(memory, id, now, input.cursor);
    return c.json({ ...page, items: page.items.slice().sort((a, b) => Date.parse(b.published_at) - Date.parse(a.published_at)), freshness: { status: memory.generated_at && now - Date.parse(memory.generated_at) < REFRESH_MS + 120_000 ? "fresh" : "unavailable", last_success_at: memory.generated_at } });
  }
  if (path === "stock-quotes") {
    const ids = z.array(z.string().regex(/^b_[0-9a-f]{12}$/)).min(1).max(100).parse(input.beats?.split(","));
    const quotes: Record<string, unknown> = {}, prices: Record<string, unknown> = {};
    for (const id of ids) {
      const q = memory.quotes[id]; if (!q || q.provider !== "alpaca") continue;
      prices[id] = { symbol: q.symbol, price: q.price, observed_at: q.observed_at, kind: q.kind, change_percent: q.change_percent };
      if (q.bid && q.ask && quoteFresh(q, now)) quotes[id] = { symbol: q.symbol, bid: q.bid, ask: q.ask, midpoint: (q.bid + q.ask) / 2, observed_at: q.observed_at };
    }
    return c.json({ source: "alpaca", feed: Object.values(memory.quotes).find(q => q.provider === "alpaca")?.feed ?? "iex", coverage: "Saved provider prices; IEX is not consolidated market coverage. Observation times are unchanged outside trading hours.", fetched_at: memory.generated_at ?? iso(now), quotes, prices });
  }
  if (path === "markets") {
    const data: CryptoMarketsPayload = { coverage: "catalog", assets: Object.values(memory.quotes).filter(q => q.provider === "coingecko" && q.provider_id).map(q => ({
      id: q.provider_id!, beat_id: q.beat_id, fetched_at: q.collected_at, symbol: q.symbol, name: SEED_BEATS.find(b => b.beat_id === q.beat_id)?.label ?? q.symbol,
      rank: null, icon_url: null, price_usd: q.price, market_cap_usd: q.market_cap, volume_24h_usd: q.volume_24h,
      change_1h: q.change_1h_percent === null ? null : q.change_1h_percent / 100, change_24h: q.change_percent === null ? null : q.change_percent / 100, change_7d: null, sparkline_7d: [], observed_at: q.observed_at })) };
    const live = data.assets.filter(q => quoteFresh(memory.quotes[q.beat_id!], now)).length, mapped = CRYPTO_CATALOG_PRICES.filter(b => b.coingecko_id);
    data.catalog_coverage = { total: CRYPTO_CATALOG_PRICES.length, mapped: mapped.length, returned: data.assets.length, quoted: live,
      unmapped: CRYPTO_CATALOG_PRICES.filter(b => !b.coingecko_id).map(b => b.beat_id), missing: [], unavailable: mapped.filter(b => !memory.quotes[b.beat_id]).map(b => b.beat_id) };
    return c.json({ source: "CoinGecko", source_url: "https://www.coingecko.com", fetched_at: memory.generated_at ?? iso(now), ttl_seconds: 720,
      freshness: { status: live ? "fresh" : memory.generated_at ? "stale" : "unavailable", last_success_at: memory.generated_at, age_seconds: memory.generated_at ? Math.max(0, (now - Date.parse(memory.generated_at)) / 1000) : null }, data });
  }
  if (path === "catalysts") return c.json({ status: "unavailable", generated_at: iso(now), coverage: id ? [{ beat_id: id, status: "unsupported", checked_at: null, snapshot: null }] : [], catalysts: [], limitations: ["Separate SEC polling is retired. Relevant filing headlines can appear in the shared news evidence."] });
  if (path === "stock-screener") {
    const universe = SEED_BEATS.filter(b => !b.asset || b.asset === "equity").map(b => ({ symbol: b.ticker, label: b.label, beat_id: b.beat_id }));
    const result: StockScreenerFeed = { generated_at: memory.generated_at ?? iso(now), policy: STOCK_SCREENER_POLICY, status: "data_hold", benchmark: "SPY",
      message: "Minute-bar screening is retired; use shared attention for labeled snapshot moves and scored news.",
      source: { provider: "alpaca", feed: "iex", coverage: "Bounded batch snapshots; no minute-bar baseline.", mode: "scheduled", last_scan_at: memory.generated_at },
      delivery: { configured: false, pending: 0, delivered: 0, failed: 0 }, universe, coverage: universe.map(a => ({ ...a, state: "data_hold", reason: "Snapshot moves and source-linked news appear in Market attention.", metrics: null })),
      active: [], recent: [], events: [], next_cursor: "0", has_more: false, evaluation: { observed: 0, pending: 0, missing: 0, mean_cost_scenario_bps: null }, limitations: ["No historical z-scores or relative-volume baselines are calculated."] };
    return c.json(result);
  }
  c.header("Cache-Control", "no-store"); return c.json({ error: { code: "retired_operation", message: "This legacy engine was retired. Use the five /v3 operations or MCP tools." } }, 410);
});
app.notFound(c => { c.header("Cache-Control", "no-store"); return c.json({ error: { code: "not_found", message: "Use one of the five /v3 operations." } }, 404); });
return app;
}
export default createApi();

export { targetForKalshi, targetForPolymarket, targetRuleNote, targetIds, isTargetEvent } from "./lib/kalshi-targets.js";
export { boundedFetch } from "./lib/bounded-fetch.js";
