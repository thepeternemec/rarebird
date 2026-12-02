import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import test from "node:test";
import ts from "typescript";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
const require = createRequire(import.meta.url);
function load(path, overrides = {}) {
  const source = readFileSync(new URL(path, new URL("../", import.meta.url)), "utf8");
  const { outputText } = ts.transpileModule(source, { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022, jsx: ts.JsxEmit.ReactJSX } });
  const module = { exports: {} };
  new Function("module", "exports", "require", outputText)(module, module.exports, name => name in overrides ? overrides[name] : name.endsWith(".css") ? {} : require(name));
  return module.exports;
}
const assetPolicy = load("../../packages/contracts/src/asset-engine.ts");
const helpers = load("components/site/event-flow-data.ts", { "@rarebird/contracts": assetPolicy });
const fixtures = load("e2e/event-fixtures.ts");
const contract = load("../../packages/contracts/src/event-flow.ts");
const { EventCard, EngineUsage } = load("components/site/event-flow.tsx", {
  "@rarebird/contracts": contract,
  "next/link": { default: ({ children, ...props }) => createElement("a", props, children) },
  "./catalog-search": { default: () => null }, "./content": { API_BASE: "/api" }, "./event-flow-data": helpers,
});
test("all deterministic fixtures obey the shared response schema and nested malformed data is rejected", () => {
  for (const mode of ["ready", "pending", "not_configured", "empty", "unavailable", "stale", "budget_exhausted", "failed"]) assert.equal(contract.EventFlowResponseSchema.safeParse(fixtures.eventFixture(mode)).success, true, mode);
  const invalid = fixtures.eventFixture(); invalid.events[0].reports[0].topics = null;
  assert.equal(contract.EventFlowResponseSchema.safeParse(invalid).success, false);
});
test("probability formatting never fabricates null, invalid or out-of-range judgments", () => {
  for (const value of [null, undefined, NaN, Infinity, -.1, 1.1, "0.9"]) assert.equal(helpers.probability(value), "Not scored");
  assert.equal(helpers.probability(0), "0.0%");
  assert.equal(helpers.probability(.973), "97.3%");
  assert.equal(helpers.probability(1), "100.0%");
});
test("mapping display routes use shared thresholds at boundaries and never route missing or failed scores", () => {
  const topic = fixtures.eventFixture().events[0].reports[0].topics[0];
  const route = (identity, relevance, status = "scored") => helpers.mappingRoute({ ...topic, identity_probability: identity, relevance_probability: relevance, status });
  assert.equal(route(.85, .70), "accepted");
  assert.equal(route(.849999, .70), "review");
  assert.equal(route(.85, .699999), "review");
  assert.equal(route(.50, .50), "review");
  assert.equal(route(.499999, .99), "excluded");
  assert.equal(route(.99, .499999), "excluded");
  assert.equal(route(.01, .99), "excluded");
  for (const status of ["pending", "failed"]) assert.equal(route(.99, .99, status), "unscored");
  for (const missing of [null, undefined, NaN, Infinity, -1, 2]) { assert.equal(route(missing, .99), "unscored"); assert.equal(route(.99, missing), "unscored"); }
});
test("excluded retrieval candidates remain source-visible and are not presented as accepted topics", () => {
  const event = fixtures.eventFixture().events[0];
  event.reports[0].topics[0].identity_probability = .01;
  const html = renderToStaticMarkup(createElement(EventCard, { event, onTopic() {} }));
  assert.match(html, /Candidate topics · retrieval is not acceptance/);
  assert.match(html, /data-route="excluded"[^>]*>Excluded by display policy/);
  assert.match(html, /data-route="review"[^>]*>Review mapping/);
  assert.match(html, /1\.0%/);
  assert.match(html, /TEST ONLY Original Wire/);
  assert.match(html, /Mapping display policy: accept at identity ≥85\.0% and relevance ≥70\.0%/);
  assert.match(html, /display decisions do not rewrite feeds or hide original reports/);
});
test("pagination retains stable event identities and greatest versions", () => {
  const first = fixtures.eventFixture().events[0];
  const older = { ...first, version: 1, title: "Must not replace newer record" };
  const next = fixtures.eventFixture("ready", "", "42").events;
  const merged = helpers.mergeEvents([first], [older, ...next]);
  assert.equal(merged.length, 2);
  assert.equal(merged[0].version, 2);
  assert.equal(merged[0].title, first.title);
});
test("duplicate labels require both computed probabilities and never conflate unscored with negative", () => {
  const pair = fixtures.eventFixture().events[0].relationships[0];
  assert.equal(helpers.relationshipLabel(pair), "Review relationship");
  assert.equal(helpers.relationshipLabel({ ...pair, duplicate_probability: .95 }), "Likely duplicate");
  assert.equal(helpers.relationshipLabel({ ...pair, duplicate_probability: .95, same_event_probability: .4 }), "Review relationship");
  assert.equal(helpers.relationshipLabel({ ...pair, duplicate_probability: null }), "Review relationship · unscored");
  assert.equal(helpers.relationshipLabel({ ...pair, status: "failed" }), "Review relationship · unscored");
});
test("topic IDs remain distinct and source links reject executable protocols", () => {
  const first = fixtures.eventFixture().events[0];
  assert.deepEqual(helpers.eventTopics(first).map(topic => topic.beat_id), [fixtures.EVENT_APPLE, fixtures.EVENT_BITCOIN]);
  assert.equal(helpers.sourceHref("https://example.com/original?q=1"), "https://example.com/original?q=1");
  for (const url of ["javascript:alert(1)", "data:text/html,hello", "/relative", "not a URL"]) assert.equal(helpers.sourceHref(url), undefined);
});
test("real event markup preserves source dates, separate pair scores and exact scoring provenance", () => {
  const html = renderToStaticMarkup(createElement(EventCard, { event: fixtures.eventFixture().events[0], onTopic() {} }));
  for (const expected of ["97.3%", "81.2%", "94.6%", "12.3%", "Same-event probability", "Duplicate probability", "TEST-ONLY-model", "TEST-ONLY-pair-model", "TEST-ONLY-pair-request", "TEST-ONLY-mapping-request", "not a current quote", "UTC", "not verified identities", "same event", "fixture-event-1"]) assert.ok(html.toLowerCase().includes(expected.toLowerCase()), expected);
  assert.match(html, /href="https:\/\/example.com\/test-only-original"/);
  assert.match(html, /dateTime="2026-11-30T15:00:00.000Z"/i);
  assert.match(html, /<details[^>]*><summary>/);
});
test("daily usage formats tiny costs, distinguishes no-limit from unset and never calls a partial subtotal a total", () => {
  assert.equal(helpers.estimatedUsd(null), "Unknown");
  assert.equal(helpers.estimatedUsd(undefined), "Unknown");
  assert.equal(helpers.estimatedUsd(-1), "Unknown");
  assert.equal(helpers.estimatedUsd(0), "$0.000000");
  assert.equal(helpers.estimatedUsd(0.0000004), "<$0.000001");
  assert.equal(helpers.estimatedUsd(0.042), "$0.042000");
  assert.equal(helpers.dailyQuestionLimit(null), "No daily limit");
  assert.equal(helpers.dailyQuestionLimit(undefined), "Not supplied");
  assert.equal(helpers.dailyQuestionLimit(50), "50 questions");
});

test("usage panel shows measured subtotals, unknown-cost attempts and official pricing, not invoices", () => {
  const usage = fixtures.eventFixture().usage;
  const html = renderToStaticMarkup(createElement(EngineUsage, { usage }));
  assert.match(html, /Day-by-day engine usage/);
  assert.match(html, /\$0\.000518/);
  assert.match(html, /\+ unknown/);
  assert.match(html, /Partial · not a total/);
  assert.match(html, /Cost not known/);
  assert.match(html, /not the provider invoice/);
  assert.match(html, /docs\.typesafe\.ai\/models/);
  assert.match(html, /\$0\.042 per million input tokens/);
  assert.match(html, /2 background · 1 manual/);
});

test("usage panel without a usable snapshot stays explicit about missing tracking", () => {
  const html = renderToStaticMarkup(createElement(EngineUsage, { usage: undefined }));
  assert.match(html, /Usage not available/);
  assert.match(html, /Missing tracking is not zero spend/);
});
test("pending, failed and stale originals remain visible without fabricated certainty", () => {
  for (const state of ["pending", "failed", "stale"]) {
    const html = renderToStaticMarkup(createElement(EventCard, { event: fixtures.eventFixture(state).events[0], onTopic() {} }));
    assert.match(html, /TEST ONLY Original Wire/);
    if (state === "stale") assert.match(html, /Stale scoring/);
    else { assert.match(html, /Not scored/); assert.doesNotMatch(html, /<strong>0\.0%<|(?:Identity|Relevance|Same event|Duplicate) 0\.0%/); assert.match(html, state === "pending" ? /Scoring pending/ : /Scoring failed/); }
  }
});
