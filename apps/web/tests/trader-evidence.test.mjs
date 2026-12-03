import assert from "node:assert/strict";
import test from "node:test";
import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import ts from "typescript";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
const require = createRequire(import.meta.url);
const contracts = await import("@rarebird/contracts");
function load(path, stubs = {}) {
  const source = readFileSync(new URL(path, import.meta.url), "utf8");
  const { outputText } = ts.transpileModule(source, { compilerOptions: { module: ts.ModuleKind.CommonJS, jsx: ts.JsxEmit.ReactJSX, target: ts.ScriptTarget.ES2022 } });
  const module = { exports: {} };
  new Function("require", "module", "exports", outputText)(name => stubs[name] ?? (name === "@rarebird/contracts" ? contracts : require(name)), module, module.exports);
  return module.exports;
}
const fixture = load("../e2e/event-fixtures.ts");
const { traderEvidence, traderRoute } = load("../lib/trader-evidence.ts");
const formatting = load("../components/site/event-flow-data.ts");
const { TraderReportDetail } = load("../components/site/trader-evidence-panel.tsx", { "@/lib/trader-evidence": { traderEvidence, traderRoute }, "@/lib/public-snapshot-url": {}, "@/lib/visible-polling": {}, "./event-flow-data": formatting, "./content": { API_BASE: "/api" }, "./typesafe-activity": { default: () => null, TypeSafeTrace: () => null } });
const now = Date.parse(fixture.EVENT_AT);
const apple = fixture.EVENT_APPLE, bitcoin = fixture.EVENT_BITCOIN;
test("probabilities remain tied to the exact selected asset and report, including null and zero", () => {
  const data = fixture.eventFixture();
  const a = traderEvidence(apple, [], data, now).stories[0];
  const b = traderEvidence(bitcoin, [], data, now).stories[0];
  assert.equal(a.lead.topic.identity_probability, .973);
  assert.equal(b.lead.topic.identity_probability, .841);
  assert.equal(a.lead.topic.beat_id, apple); assert.equal(b.lead.topic.beat_id, bitcoin);
  data.events[0].reports[0].topics[0] = { ...data.events[0].reports[0].topics[0], identity_probability: .01 };
  const filtered = traderEvidence(apple, [], data, now);
  assert.equal(filtered.excluded, 1); assert.equal(filtered.stories[0].reports.length, 1);
  assert.notEqual(filtered.stories[0].lead.id, data.events[0].reports[0].report_id);
  assert.equal(traderRoute(null), "unscored");
});
test("raw current reporting stays available when semantic scoring has no asset coverage", () => {
  const raw = [{ id: "1", title: "Apple supplier update", source: "Wire", url: "https://example.com/new", published_at: fixture.EVENT_AT, first_indexed_at: fixture.EVENT_AT }];
  const view = traderEvidence(apple, raw, null, now);
  assert.equal(view.stories.length, 1); assert.equal(view.scored, 0); assert.equal(view.duplicates, 0);
  const html = renderToStaticMarkup(createElement(TraderReportDetail, { story: view.stories[0], ticker: "AAPL" }));
  assert.match(html, /Not scored/); assert.doesNotMatch(html, />0\.0%</);
  assert.match(html, /Source &amp; provenance/); assert.doesNotMatch(html, /<details/);
});
test("same report read from raw and scored data is a join, not a counted duplicate", () => {
  const flow = fixture.eventFixture();
  flow.events[0].reports[0].report_id = "r_1";
  const row = flow.events[0].reports[0];
  const raw = [{ id: "1", title: row.title, source: row.source, url: row.url, published_at: row.published_at, first_indexed_at: row.first_seen_at }];
  const view = traderEvidence(apple, raw, flow, now);
  assert.equal(view.stories.length, 1); assert.equal(view.duplicates, 0);
  raw.push({ ...raw[0], id: "2", url: "https://example.com/rotating-rss-copy" });
  assert.equal(traderEvidence(apple, raw, flow, now).duplicates, 1);
});
test("all source timestamps, mapping and pair provenance are visible together without disclosures", () => {
  const story = traderEvidence(apple, [], fixture.eventFixture(), now).stories[0];
  const html = renderToStaticMarkup(createElement(TraderReportDetail, { story, ticker: "AAPL" }));
  for (const text of ["97.3%", "81.2%", "94.6%", "12.3%", "TEST-ONLY-model", "TEST-ONLY-pair-model", "TEST-ONLY-mapping-request", "TEST-ONLY-pair-request", "Collected", "Scored", "Published"]) assert.ok(html.includes(text), text);
  assert.doesNotMatch(html, /<details/);
});
test("stale source publications cannot enter a current trader headline window", () => {
  assert.equal(traderEvidence(apple, [], fixture.eventFixture(), now + 2 * 86400000).stories.length, 0);
});
test("a later exclusion for the same exact original cannot leave an older accepted copy in the asset window", () => {
  const flow = fixture.eventFixture();
  const first = flow.events[0].reports[0];
  const rejected = { ...first, report_id: first.report_id + "-copy", topics: first.topics.map(topic => ({ ...topic, scored_at: "2026-11-30T15:05:00.000Z", identity_probability: .01 })) };
  flow.events.push({ ...flow.events[0], event_id: "late-copy", reports: [rejected], relationships: [] });
  const result = traderEvidence(apple, [], flow, now + 600000);
  assert.ok(result.stories.every(story => story.reports.every(row => row.title !== first.title)));
});
const { TypeSafeTrace } = load('../components/site/typesafe-activity.tsx', { './content': {API_BASE:'/api'} });
const { typeSafeRecord } = load('../e2e/typesafe-fixtures.ts');
test('full TypeSafe trace exposes all low/zero judgments, exact JSON and request provenance', () => {
  const record=typeSafeRecord();
  const html=renderToStaticMarkup(createElement(TypeSafeTrace,{record}));
  for(const text of ['Identity: ', '1.0%', '2.0%', '0.0%', '99.0%', 'jev-fixture-requested', 'jev-fixture-returned', 'exact-provider-request', 'exact-fixture-hash', '2026-11-26', '1234', '56']) assert.ok(html.includes(text),text);
  assert.doesNotMatch(html,/<details/);
  record.capture='legacy';record.input=null;record.output=null;
  const legacy=renderToStaticMarkup(createElement(TypeSafeTrace,{record}));
  assert.match(legacy,/not_recorded/); assert.match(legacy,/not a reconstructed request/);
  record.status='failed';record.stored_judgments=[];record.failure_code='typesafe_invalid_response';
  const failed=renderToStaticMarkup(createElement(TypeSafeTrace,{record}));
  assert.match(failed,/No validated answer/); assert.doesNotMatch(failed,/0\.0%/);
});
