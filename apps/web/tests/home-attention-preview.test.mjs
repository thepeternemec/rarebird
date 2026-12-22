import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import test from "node:test";
import ts from "typescript";
import { createElement as h } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import * as contracts from "@rarebird/contracts";
const require = createRequire(import.meta.url);
const read = path => readFileSync(new URL(path, import.meta.url), "utf8");
function load(source, stubs = {}) {
  const { outputText } = ts.transpileModule(source, { compilerOptions: { module: ts.ModuleKind.CommonJS, jsx: ts.JsxEmit.ReactJSX } });
  const module = { exports: {} };
  new Function("module", "exports", "require", outputText)(module, module.exports, name => Object.hasOwn(stubs, name) ? stubs[name] : require(name));
  return module.exports;
}
const news = load(read("../components/site/news-discoveries.tsx"), { "./share-discovery": { default: () => null }, "@/lib/discovery-sharing": {
  assetSharePath: n => `/app/${n.asset === "crypto" ? "crypto" : "stocks"}?beat=${n.beat_id}#asset-window`, safeEvidenceUrl: s => s.startsWith("https://") ? s : undefined,
} });
const source = read("../components/site/home-attention-preview.tsx");
const { HomeAttentionPreviewPanel: Panel } = load(source, { "./cloud-layers": load(read("../components/site/cloud-layers.tsx")), "./news-discoveries": news, "./share-discovery": { default: () => null }, "@rarebird/contracts": contracts, "./use-attention-feed": {}, "./home-attention-preview.css": {} });
const { attentionFixture, emergingAttentionFixture } = load(read("../e2e/attention-fixtures.ts"));
const now = Date.parse("2026-11-30T15:00:10Z");
const render = props => renderToStaticMarkup(h(Panel, { now, ...props }));

test("homepage excerpts use exact saved assessment identity, score, evidence and app-only investigation links", () => {
  const data = attentionFixture(); data.ranking.push({ ...attentionFixture("crypto").ranking[0], id: "TEST_ONLY_crypto" });
  const html = render({ data });
  for (const text of ["TEST_ONLY_assessment", "TEST_ONLY_crypto", "72.5", "TEST ONLY measured move", "Partial coverage", "Assessed", "Expires", "TEST ONLY publisher", "TypeSafe AI", "Pause attention feed", "Looping 2 current findings"]) assert.ok(html.includes(text), text);
  assert.doesNotMatch(html, /TEST ONLY fresh market|TEST ONLY a corrected report/);
  assert.equal([...html.matchAll(/data-assessment-id=/g)].length, 2, "copies cannot masquerade as more assessed assets");
  assert.match(html, /class="ha-group ha-group-copy" aria-hidden="true"/);
  assert.match(html, /tabindex="-1"/);
  assert.match(html, /href="\/app\/stocks\?beat=b_bb964843350e#asset-window"/);
  assert.match(html, /href="\/app\/crypto\?beat=b_06c91290de1c#asset-window"/);
  assert.match(html, /href="https:\/\/example.test\/report"/);
  assert.match(html, /not probabilities or price forecasts/);
  assert.doesNotMatch(html, /<textarea|<form|aria-label="Ask Rarebird"/);
});

test("expired, future and failed snapshots never masquerade as current homepage findings", () => {
  for (const mode of ["feed_expired", "row_expired", "future", "failed", "unavailable"]) {
    const data = attentionFixture();
    if (mode === "feed_expired") data.valid_until = "2026-11-30T14:59:00Z";
    if (mode === "row_expired") data.ranking[0].expires_at = "2026-11-30T14:59:00Z";
    if (mode === "future") data.ranking[0].evaluated_at = "2026-11-30T15:00:20Z";
    if (mode === "unavailable") data.status = "unavailable";
    const html = render({ data, failed: mode === "failed" });
    assert.doesNotMatch(html, /data-assessment-id=/, mode);
    assert.match(html, /Preview unavailable|not a quiet-market claim/, mode);
  }
});

test("a no-news move keeps its market source and is not presented as a news-free market claim", () => {
  const data = attentionFixture("crypto"); data.ranking[0].news = []; data.ranking[0].finding = "unexplained_move";
  const html = render({ data });
  assert.match(html, /TEST ONLY market/); assert.match(html, /No supported news match/);
  assert.match(html, /unexplained move/);
});

test("ticker stays bounded to three saved findings and never adds inference or collection", () => {
  const data = attentionFixture(); data.ranking = Array.from({ length: 8 }, (_, n) => ({ ...data.ranking[0], id: `TEST_${n}` }));
  assert.equal([...render({ data }).matchAll(/data-assessment-id=/g)].length, 3);
  const reader = read("../components/site/use-attention-feed.ts");
  assert.match(source, /useAttentionFeed/);
  assert.match(reader, /\/v2\/attention\?limit=3/); assert.match(reader, /intervalMs: 600_000/); assert.match(reader, /startVisiblePolling/);
  assert.doesNotMatch(source + reader, /method:\s*["']POST|evaluateTypeSafe|\/cron\/|\/collection/);
});


test("shared cards distinguish newly attached reporting from continuing watches without altering scores", () => {
  for (const [reason, changed_at, label] of [
    ["new_reporting", "2026-11-30T14:59:00Z", "New reporting"],
    ["market_change", "2026-11-30T14:59:00Z", "Market changed"],
    ["first_observed", "2026-11-30T13:00:00Z", "Ongoing watch"],
  ]) {
    const data = attentionFixture();
    data.ranking[0].discovery = { tracked_since: "2026-11-30T14:00:00Z", changed_at, reason, report_keys: [], anchor: null };
    const html = render({ data });
    assert.ok(html.includes(label)); assert.ok(html.includes("72.5"));
    assert.ok(html.includes("Evidence changed"));
  }
});


test("card excerpt exposes the development and attributes its exact lead report", () => {
  const data = attentionFixture(), row = data.ranking[0];
  row.news.push({ ...row.news[0], report_id: "material", title: "Issuer cuts annual profit outlook", source: "Results wire", url: "https://example.test/results" });
  row.lead_report_id = "material";
  row.what_changed = "“Issuer cuts annual profit outlook” — Results wire. " + "Supporting measurements and limitations remain in the full assessment. ".repeat(4);
  const html = render({ data });
  assert.match(html, /class="ha-change">“Issuer cuts annual profit outlook”/);
  assert.match(html, /class="ha-source"><a href="https:\/\/example.test\/results"/);
  assert.doesNotMatch(html, /class="ha-source"><a href="https:\/\/example.test\/report"/);
  row.lead_report_id = null;
  row.what_changed = "TEST ONLY trading volume was 3 times its baseline; price moved down 0.15%.";
  const market = render({ data });
  assert.match(market, /class="ha-source"><a href="https:\/\/example.test\/market"/);
});

test("Emerging requires qualifying status AND an explicitly quiet structured response", () => {
  for (const [status, market_response, qualifies, label, response] of [
    ["emerging", "no_significant_response_observed", true, "Emerging", "No significant response observed"],
    ["developing", "no_significant_response_observed", true, "New development", "No significant response observed"],
    ["developing", "reaction_underway", true, "New development", "Reaction underway"],
    ["developing", "unknown", true, "New development", "Unknown"],
    ["emerging", "unknown", true, "New development", "Unknown"],
    ["emerging", undefined, true, "New development", "Unknown"],
    ["emerging", "reaction_underway", true, "New development", "Reaction underway"],
    ["emerging", "no_significant_response_observed", false, "Not qualifying", "No significant response observed"],
    ["insufficient_evidence", "unknown", false, "Insufficient evidence", "Unknown"],
  ]) {
    const data = emergingAttentionFixture(); Object.assign(data.ranking[0].emerging, { status, market_response, qualifies });
    const html = render({ data });
    assert.ok(html.includes(`${label} · Stock`), `${status}/${market_response}/${qualifies}`);
    assert.ok(html.includes(`Response: ${response}`));
    if (label !== "Emerging") assert.doesNotMatch(html, />Emerging ·/);
  }
});

test("qualifying development cards lead with prose and significance, leaving original scores for Details", () => {
  const data = emergingAttentionFixture("crypto"), original = structuredClone(data.ranking[0]);
  const html = render({ data });
  assert.match(html, /TEST ONLY issuer reports a new supply agreement/);
  assert.match(html, /TEST ONLY supply terms could change revenue/);
  assert.match(html, /Emerging · Crypto/);
  assert.doesNotMatch(html, /class="ha-score"|72\.5|unpriced|before the market|early opportunity/i);
  assert.match(html, /href="\/app\/crypto\?beat=b_06c91290de1c#asset-window"/);
  assert.deepEqual(data.ranking[0], original);
});


function independentNews(asset = "equity") {
  const row = attentionFixture(asset).ranking[0];
  return { beat_id: row.beat_id, ticker: row.ticker, label: row.label, asset, known_at: row.evaluated_at, expires_at: row.expires_at,
    priority: 40, score_kind: "heuristic_evidence_priority_not_probability", report: { ...row.news[0], report_id: "INDEPENDENT_REPORT",
      title: "TEST ONLY independent news discovery", model: "jev-test", request_hash: "original-request", scored_at: row.evaluated_at,
      product: .67, recency_weight: .99, contribution: .66 } };
}
for (const asset of ["equity", "crypto"]) {
  test(`${asset} workspace shares one heading and strip for news and assessed findings`, () => {
    const data = attentionFixture(asset); data.news_discoveries = [independentNews(asset), independentNews(asset === "crypto" ? "equity" : "crypto")];
    const html = render({ data, workspaceAsset: asset, onNewsInspect() {} });
    assert.equal((html.match(/<h2/g) ?? []).length, 1);
    assert.equal((html.match(/class="ha-track"/g) ?? []).length, 1);
    assert.equal((html.match(/data-news-id=/g) ?? []).length, 1);
    assert.equal((html.match(/data-assessment-id=/g) ?? []).length, 1);
    assert.match(html, /News discoveries and market moves, together/);
    assert.match(html, /Looping 2 current findings/);
    assert.doesNotMatch(html, /nd-panel|nd-list/);
  });
}
test("a report already leading an assessment appears once in the shared strip", () => {
  const data = attentionFixture(); const n = independentNews(); n.report.report_id = data.ranking[0].news[0].report_id; data.news_discoveries = [n];
  const html = render({ data, workspaceAsset: "equity" });
  assert.doesNotMatch(html, /data-news-id=/); assert.match(html, /Looping 1 current finding/);
});
test("independent news survives empty assessments but expired, future and failed evidence does not", () => {
  const data = attentionFixture("crypto"); data.ranking = []; data.news_discoveries = [independentNews("crypto")];
  assert.match(render({ data, workspaceAsset: "crypto" }), /data-news-id=/);
  assert.doesNotMatch(render({ data, workspaceAsset: "crypto", failed: true }), /data-news-id=/);
  for (const update of [n => { n.expires_at = new Date(now).toISOString(); }, n => { n.report.published_at = new Date(now + 1).toISOString(); }]) {
    const changed = structuredClone(data); update(changed.news_discoveries[0]);
    assert.doesNotMatch(render({ data: changed, workspaceAsset: "crypto" }), /data-news-id=/);
  }
});


test("a news report is not hidden when the assessment explicitly has no displayed lead", () => {
  const data = attentionFixture(); const n = independentNews();
  n.report.report_id = data.ranking[0].news[0].report_id; data.ranking[0].lead_report_id = null; data.news_discoveries = [n];
  assert.match(render({ data, workspaceAsset: "equity" }), /data-news-id=/);
});

test("landing shows independent stock and crypto news before combined assessments exist, with three originals", () => {
  const data = attentionFixture(); data.ranking = [];
  data.news_discoveries = [independentNews(), independentNews("crypto"), { ...independentNews(), beat_id: "another", report: { ...independentNews().report, report_id: "third" } }, { ...independentNews(), beat_id: "fourth" }];
  const html = render({ data });
  assert.equal((html.match(/data-news-id=/g) ?? []).length, 3);
  assert.match(html, /Looping 3 current findings/);
  assert.match(html, /\/app\/crypto\?beat=/);
  assert.doesNotMatch(html, /data-assessment-id=/);
});
