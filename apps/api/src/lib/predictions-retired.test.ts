import assert from "node:assert/strict";
import { test } from "node:test";
import app from "../index.js";
import { AgentToolSchema, NEWS_TOOLS, type StockAlert } from "@rarebird/contracts";
import { stockAlertWithoutPrediction, visibleStockAlert } from "./stock-screener-store.js";

test("retired prediction APIs return Gone without exposing stored forecasts", async () => {
  for (const path of ["/v2/predictions", "/v2/forecasts", "/v2/btc-pilot", "/v2/kumo-feeds", "/v2/stock-model"]) {
    {
      const response = await app.request(path);
      assert.equal(response.status, 410, path);
      assert.equal((await response.json() as { error: { code: string } }).error.code, "feature_removed");
    }
    assert.equal((await app.request(path, { method: "POST" })).status, path === "/v2/predictions" ? 410 : 404);
  }
  const directory = await (await app.request("/")).json() as { routes: string[] };
  assert.ok(!directory.routes.some(path => /predictions|forecasts|btc-pilot|kumo|stock-model/.test(path)));
  assert.equal(AgentToolSchema.safeParse("forecasts").success, false);
  assert.ok(!NEWS_TOOLS.some(tool => /kumo|forecast scorecards|Includes experimental hourly/i.test(tool.description)));
});

test("legacy prediction fields are omitted without rewriting historical setup state", () => {
  const stored = { state: "active", closed_at: null, valid_until: "2026-11-29T16:01:00Z", expires_at: "2026-11-29T16:05:00Z", prediction: { probability: .8 } } as StockAlert & { prediction: unknown };
  const historical = stockAlertWithoutPrediction(stored);
  assert.equal(historical.state, "active");
  assert.equal("prediction" in historical, false);
  assert.equal(visibleStockAlert(stored, Date.parse("2026-11-30T16:00:00Z")).state, "expired");
  assert.equal("prediction" in visibleStockAlert(stored, Date.parse("2026-11-30T16:00:00Z")), false);
  assert.ok(stored.prediction, "stored audit history is not mutated");
});
