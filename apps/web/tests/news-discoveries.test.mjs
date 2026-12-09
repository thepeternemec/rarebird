import assert from "node:assert/strict";
import { test } from "node:test";
import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import ts from "typescript";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
const require = createRequire(import.meta.url);
const source = readFileSync(new URL("../components/site/news-discoveries.tsx", import.meta.url), "utf8");
const js = ts.transpileModule(source, { compilerOptions: { module: ts.ModuleKind.CommonJS, jsx: ts.JsxEmit.ReactJSX } }).outputText;
const module = { exports: {} };
new Function("module", "exports", "require", js)(module, module.exports, name => name === "./news-discoveries.css" ? {}
  : name === "./share-discovery" ? { default: () => null }
  : name === "@/lib/discovery-sharing" ? { assetSharePath: n => `/app/crypto?beat=${n.beat_id}#asset-window`, safeEvidenceUrl: s => s.startsWith("https://") ? s : undefined }
  : require(name));
const now = Date.parse("2026-12-09T08:00:00Z"), iso = delta => new Date(now + delta).toISOString();
const data = () => ({ status: "partial", valid_until: iso(60000), ranking: [], coverage: { truncated: true }, news_discoveries: [{
  beat_id: "b_06c91290de1c", ticker: "BTC", label: "Bitcoin", asset: "crypto", expires_at: iso(3600000),
  report: { title: "TEST ONLY Bitcoin treasury sale repays debt", source: "TEST Publisher", url: "https://example.com/report", published_at: iso(-3600000),
    identity: .94, relevance: .83, novelty: .82, materiality: .62, report_id: "test", model: "jev-test", scored_at: iso(-3000000), request_hash: "original-request" },
}] });
const render = (d, extra = {}) => renderToStaticMarkup(createElement(module.exports.NewsDiscoveries, { data: d, now, asset: "crypto", ...extra }));

test("crypto news discovery renders independently of empty market rankings and links to the exact price/news window", () => {
  const html = render(data());
  for (const text of ["News discoveries", "TEST ONLY Bitcoin treasury sale", "TEST Publisher", "Partial coverage", "Evidence", "original-request", "jev-test", "#asset-window", "Open BTC price and news"]) assert.ok(html.includes(text), text);
  assert.doesNotMatch(html, /attention \/100|unpriced opportunity|<script/);
});
test("expired, future or wrong-class discovery is withheld; stale snapshots and failures have honest states", () => {
  for (const change of [n => { n.expires_at = iso(0); }, n => { n.asset = "equity"; }, n => { n.report.published_at = iso(1); }]) {
    const d = data(); change(d.news_discoveries[0]); assert.doesNotMatch(render(d), /TEST ONLY Bitcoin treasury sale/);
  }
  assert.match(render(data(), { failed: true }), /temporarily unavailable/);
  const stale = data(); stale.valid_until = iso(0); assert.match(render(stale), /temporarily unavailable/);
  const pending = data(); delete pending.news_discoveries; assert.match(render(pending), /next background scan/);
});
