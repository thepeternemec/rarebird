import assert from "node:assert/strict";
import { test } from "node:test";
import { reasonAboutQuestion } from "./research-model.js";
import { planAgent } from "./agent-plan.js";
import { generateIntelligence } from "./intelligence-model.js";
import { runIntelligence } from "./intelligence.js";
test("retired generative paths cannot spend provider credits even when credentials are passed", async () => {
  let calls = 0;
  const request: typeof fetch = async () => { calls++; throw new Error("must not call another provider"); };
  let reason = "";
  assert.equal(await reasonAboutQuestion({ question: "Apple risks", intent: "risk", context: "risk", assets: [], evidence: [], limitations: [] }, "fixture", request, value => { reason = value; }), null);
  assert.equal(reason, "legacy_model_retired");
  assert.ok((await planAgent({ question: "Apple news", history: [] }, "fixture", request)).tools.includes("reporting"));
  await assert.rejects(generateIntelligence([], [], { label: "Apple", ticker: "AAPL" }, "fixture"), /legacy_model_retired/);
  assert.equal((await runIntelligence("fixture")).claimed, 0);
  assert.equal(calls, 0);
});
