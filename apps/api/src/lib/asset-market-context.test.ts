import assert from "node:assert/strict";
import { test } from "node:test";
import { SEED_BEATS } from "@rarebird/contracts";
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
