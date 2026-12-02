import assert from "node:assert/strict";
import { test } from "node:test";
import { AssetEngineRequestSchema, DEFAULT_ASSET_THRESHOLDS, SEED_BEATS, routeAssetHeadline, type AssetHeadline, type AssetEngineResponse } from "@rarebird/contracts";
import { assetQuestions, evaluateAssetFeed, inspectAssetFeed } from "./asset-engine.js";
import { evaluateTypeSafe, type TypeSafeInput, type TypeSafeResult } from "./typesafe.js";
import { marketFreshness } from "./asset-engine-data.js";
import { NewsError } from "./news.js";
import app from "../index.js";

const now = Date.parse("2026-12-02T10:00:00Z");
const apple = SEED_BEATS.find(item => item.ticker === "AAPL" && item.asset !== "crypto")!;
const bitcoin = SEED_BEATS.find(item => item.ticker === "BTC" && item.asset === "crypto")!;
const titles = ["Cupertino's iPhone maker launches a new product", "Apple orchard expands its fruit harvest", "Apple appears in a promotional ticker list"];
const headlines: AssetHeadline[] = titles.map((title, index) => ({ id: String(30 - index), title, source: "Fixture Wire",
  url: `https://example.com/${index}`, published_at: "2026-12-02T09:30:00Z", first_indexed_at: "2026-12-02T09:55:00Z" }));
const unavailable: AssetEngineResponse["market"] = { status: "unavailable", provider: null, instrument: null, price_usd: null, observed_at: null, source_url: null };
const answer = (values: Array<[number, number]> = [[.98, .9], [.01, .01], [.8, .6]]): TypeSafeResult => ({ model: "jev-fixture", answers: Object.fromEntries(values.flatMap(([identity, relevance], index) => [
  [`identity_${index}`, { type: "noul", noul: identity }], [`relevance_${index}`, { type: "noul", noul: relevance }],
])), request_id: "fixture-request", request_hash: "fixture-hash", usage: { input_tokens: 123, output_tokens: 12 }, cached: false });
const deps = { now: () => now, configured: () => true, reserve: async () => {},
  read: async () => ({ headlines, has_more: true, last_success_at: "2026-12-02T09:59:00Z" }),
  market: async () => unavailable, evaluate: async (_input: TypeSafeInput) => answer() };

test("asset engine validates exact scope, bounded pages and coherent routing thresholds", () => {
  for (const raw of [{}, { beat_id: "AAPL" }, { beat_id: apple.beat_id, limit: 51 }, { beat_id: apple.beat_id, question: "invent an event" },
    { beat_id: apple.beat_id, before_id: "9999999999999999999" }, { beat_id: apple.beat_id, thresholds: { identity: .7, relevance: .7, review: .8 } }])
    assert.equal(AssetEngineRequestSchema.safeParse(raw).success, false);
  assert.deepEqual(AssetEngineRequestSchema.parse({ beat_id: apple.beat_id }).thresholds, DEFAULT_ASSET_THRESHOLDS);
  assert.equal(routeAssetHeadline(.85, .7, DEFAULT_ASSET_THRESHOLDS), "accepted");
  assert.equal(routeAssetHeadline(.8, .6, DEFAULT_ASSET_THRESHOLDS), "review");
  assert.equal(routeAssetHeadline(.99, .1, DEFAULT_ASSET_THRESHOLDS), "excluded");
});

test("raw titles reach TypeSafe unchanged, including fruit and indirect company references", async () => {
  const result = await evaluateAssetFeed({ beat_id: apple.beat_id }, { ...deps, evaluate: async input => {
    assert.equal(Object.keys(input.questions).length, headlines.length * 2);
    const state = input.state as { asset: { beat_id: string; ticker: string; asset_class: string }; headlines: { title: string }[] };
    assert.deepEqual(state.headlines.map(item => item.title), titles);
    assert.equal(state.asset.beat_id, apple.beat_id); assert.equal(state.asset.ticker, "AAPL"); assert.equal(state.asset.asset_class, "equity");
    assert.ok(!JSON.stringify(input.state).includes("fixture-key"));
    return answer();
  } });
  assert.equal(result.status, "evaluated");
  assert.deepEqual(result.judgments.map(item => item.route), ["accepted", "excluded", "review"]);
  assert.equal(result.judgments[0]!.title, titles[0]);
  assert.equal(result.feed.next_before_id, "28");
  assert.equal(result.model, "jev-fixture");
  assert.equal(result.market.status, "unavailable", "a missing quote is not missing semantic evidence");
});

test("inspection never evaluates, and unknown identities or missing setup do not read or spend", async () => {
  let calls = 0;
  const evaluate = async () => { calls++; return answer(); };
  const preview = await inspectAssetFeed({ beat_id: apple.beat_id }, { ...deps, evaluate });
  assert.equal(preview.status, "not_evaluated"); assert.equal(preview.judgments.length, 0); assert.equal(calls, 0);
  await assert.rejects(evaluateAssetFeed({ beat_id: "b_000000000000" }, { ...deps, evaluate }), (error: unknown) => error instanceof NewsError && error.status === 404);
  await assert.rejects(evaluateAssetFeed({ beat_id: apple.beat_id }, { ...deps, configured: () => false, read: async () => { throw new Error("must not read"); }, evaluate }), /TYPESAFE_API_KEY/);
  assert.equal(calls, 0);
});

test("stale, empty and future-only pages never request model judgments or reserve credits", async () => {
  let reserved = 0, called = 0;
  for (const source of [
    { headlines, has_more: false, last_success_at: "2026-12-01T10:00:00Z" },
    { headlines: [], has_more: false, last_success_at: "2026-12-02T09:59:00Z" },
    { headlines: [{ ...headlines[0]!, published_at: "2026-12-02T10:00:01Z" }], has_more: false, last_success_at: "2026-12-02T09:59:00Z" },
  ]) {
    const result = await evaluateAssetFeed({ beat_id: apple.beat_id }, { ...deps, read: async () => source,
      reserve: async () => { reserved++; }, evaluate: async () => { called++; return answer(); } });
    assert.ok(["stale_feed", "no_evidence"].includes(result.status)); assert.equal(result.judgments.length, 0);
  }
  assert.equal(reserved, 0); assert.equal(called, 0);
});

test("budget or provider failures remain errors rather than negative asset matches", async () => {
  let calls = 0;
  await assert.rejects(evaluateAssetFeed({ beat_id: apple.beat_id }, { ...deps,
    reserve: async () => { throw new NewsError("evaluation_budget_unavailable", "No budget", 503); }, evaluate: async () => { calls++; return answer(); } }), /No budget/);
  assert.equal(calls, 0);
  await assert.rejects(evaluateAssetFeed({ beat_id: apple.beat_id }, { ...deps,
    evaluate: async () => { throw new NewsError("typesafe_unavailable", "Provider failed", 503); } }), /Provider failed/);
});

test("Bitcoin identity remains crypto; provider observation freshness rejects future timestamps", () => {
  const input = assetQuestions(bitcoin, [headlines[0]!]);
  const state = input.state as { asset: { ticker: string; asset_class: string } };
  assert.equal(state.asset.ticker, "BTC"); assert.equal(state.asset.asset_class, "crypto");
  assert.equal(marketFreshness("2026-12-02T11:00:00Z", now), "stale");
  assert.equal(marketFreshness(null, now), "unavailable");
});

test("TypeSafe HTTP adapter validates every probability and redacts provider failures", async () => {
  const previous = process.env.TYPESAFE_API_KEY; process.env.TYPESAFE_API_KEY = "fixture-key-private";
  const input = assetQuestions(apple, headlines);
  try {
    const result = await evaluateTypeSafe(input, async (url, init) => {
      assert.equal(url, "https://api.typesafe.ai/v1/systemone");
      assert.equal(new Headers(init?.headers).get("authorization"), "Bearer fixture-key-private");
      assert.equal(init?.redirect, "error"); assert.ok(init?.signal);
      assert.ok(!String(init?.body).includes("fixture-key-private"));
      return Response.json(answer(), { headers: { "x-request-id": "provider-fixture" } });
    });
    assert.match(result.request_hash, /^[a-f0-9]{64}$/); assert.equal(result.request_id, "provider-fixture");
    for (const raw of [ { ...answer(), answers: {} }, { ...answer(), answers: { ...answer().answers, extra: { type: "noul", noul: .5 } } },
      { ...answer(), answers: { ...answer().answers, identity_0: { type: "noul", noul: 1.1 } } },
      { ...answer(), answers: { ...answer().answers, identity_0: { type: "noul", noul: "0.9" } } } ])
      await assert.rejects(evaluateTypeSafe(input, async () => Response.json(raw)), (error: unknown) => error instanceof NewsError && error.status === 502);
    await assert.rejects(evaluateTypeSafe(input, async () => new Response("private submitted evidence fixture-key-private", { status: 401 })),
      (error: unknown) => error instanceof NewsError && !error.message.includes("fixture-key-private") && !error.message.includes("submitted evidence"));
    await assert.rejects(evaluateTypeSafe(input, async () => { throw new Error("network"); }), (error: unknown) => error instanceof NewsError && error.code === "typesafe_unavailable");
  } finally { if (previous === undefined) delete process.env.TYPESAFE_API_KEY; else process.env.TYPESAFE_API_KEY = previous; }
});

test("public discovery is read-only and old prediction requests cannot invoke Jev", async () => {
  const discovery = await app.request("/v2/asset-engine");
  const data = await discovery.json() as { purpose: string; forecasts: boolean };
  assert.equal(data.purpose, "headline_asset_identity_and_relevance"); assert.equal(data.forecasts, false);
  for (const method of ["GET", "POST"]) assert.equal((await app.request("/v2/predictions", { method })).status, 410);
  for (const body of ["not-json", JSON.stringify({ beat_id: "AAPL" })])
    assert.equal((await app.request("/v2/asset-engine", { method: "POST", body })).status, 400);
  assert.equal((await app.request("/v2/asset-engine", { method: "POST", body: "x".repeat(4097) })).status, 413);
});
