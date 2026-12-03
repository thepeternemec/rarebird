import assert from "node:assert/strict";
import { test } from "node:test";
import { SEED_BEATS, cryptoCatalogPriceId, type CryptoMarketRow } from "@rarebird/contracts";
import { assetMarketContext } from "./asset-engine-data.js";
import { assetQuestions } from "./asset-engine.js";
import { researchQuoteIds } from "./stock-research-quotes.js";

test("index points, commodity contracts and bond yields are not dollar share quotes", async () => {
  for (const assetClass of ["index", "commodity", "bond"] as const) {
    const asset = SEED_BEATS.find(item => item.asset === assetClass)!;
    assert.ok(asset);
    assert.throws(() => researchQuoteIds(asset.beat_id), /invalid_stock_selection/);
    const market = await assetMarketContext(asset, Date.parse("2026-12-02T12:00:00Z"));
    assert.equal(market.status, "unsupported");
    assert.equal(market.price_usd, null);
    assert.equal(market.provider, null);
  }
});

test("listed ETF identities remain valid for attributed share observations", () => {
  const fund = SEED_BEATS.find(item => item.asset === "etf" && item.ticker === "SPY")!;
  assert.deepEqual(researchQuoteIds(fund.beat_id), [fund.beat_id]);
});

test("catalog crypto context shares exact-mapped prices beyond the old three-coin scope", async () => {
  const asset = SEED_BEATS.find(row => row.asset === "crypto" && row.ticker === "SUI")!, id = cryptoCatalogPriceId(asset.beat_id)!;
  const now = Date.parse("2026-12-03T20:00:00Z"), observed = new Date(now - 1000).toISOString();
  const row: CryptoMarketRow = { id, name: "Renamed provider display", symbol: "NEW", rank: null, icon_url: null,
    price_usd: 12.34, market_cap_usd: null, volume_24h_usd: null, change_1h: null, change_24h: null, change_7d: null, sparkline_7d: [], observed_at: observed };
  const snapshot = { source: "coingecko" as const, source_url: "https://www.coingecko.com", fetched_at: observed, ttl_seconds: 120,
    freshness: { status: "fresh" as "fresh" | "stale", age_seconds: 1, refresh_in_seconds: 119 }, data: { coverage: "catalog" as const, assets: [row] } };
  const read = async () => snapshot;
  assert.deepEqual(await assetMarketContext(asset, now, read), { provider: "coingecko", instrument: id, status: "fresh", price_usd: 12.34, observed_at: observed, source_url: snapshot.source_url });
  snapshot.freshness.status = "stale";
  assert.equal((await assetMarketContext(asset, now, read)).status, "stale");
  snapshot.freshness.status = "fresh"; snapshot.data.assets = [{ ...row, id: "unrelated-sui", symbol: "SUI", name: "Sui" }];
  const missing = await assetMarketContext(asset, now, read); assert.equal(missing.status, "unavailable"); assert.equal(missing.price_usd, null);
  const unresolved = SEED_BEATS.find(row => row.asset === "crypto" && row.ticker === "DASH")!;
  assert.equal((await assetMarketContext(unresolved, now, async () => { throw new Error("unmapped identities must not request a quote"); })).status, "unsupported");
});

test("TypeSafe receives the sourced market context, not fabricated price targets", () => {
  const asset = SEED_BEATS.find(item => item.ticker === "AAPL")!;
  const market = { provider: "alpaca" as const, instrument: "AAPL", status: "stale" as const,
    price_usd: 123.45, observed_at: "2026-12-01T21:00:00Z", source_url: "https://example.com/quote" };
  const input = assetQuestions(asset, [], market);
  const state = input.state as { market: Record<string, unknown>; retrieval_note: string };
  assert.deepEqual(state.market, { provider: market.provider, instrument: market.instrument, status: "stale",
    price_usd: market.price_usd, observed_at: market.observed_at });
  assert.match(state.retrieval_note, /not a forecast/);
});
