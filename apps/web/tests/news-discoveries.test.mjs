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
const block = (extra = {}) => renderToStaticMarkup(createElement(module.exports.NewsDiscoveryBlock, { row: data().news_discoveries[0], onInspect() {}, ...extra }));

test("news uses the shared attention card geometry, actions and real asset identity without a synthetic attention score", () => {
  const html = block();
  for (const text of ["ha-card ha-news", "News discovery", "TEST ONLY Bitcoin treasury sale", "TEST Publisher", "Evidence", "#asset-window", "Open BTC price and news", "Expires"]) assert.ok(html.includes(text), text);
  assert.doesNotMatch(html, /attention \/100|original-request|jev-test|<h2|unpriced opportunity|<script/);
});
test("news evidence keeps exact original scores, model and provenance on request", () => {
  const row = data().news_discoveries[0]; row.known_at = null;
  const original = structuredClone(row);
  const html = renderToStaticMarkup(createElement(module.exports.NewsDiscoveryDetail, { row, onClose() {} }));
  for (const text of ["News discovery evidence", "original-request", "jev-test", "identity 0.94", "materiality 0.62", "Collected Unknown", "Market response and whether this information is priced in are unknown", "Close finding"]) assert.ok(html.includes(text), text);
  assert.deepEqual(row, original);
});
test("visual news copies do not duplicate the original identity or keyboard actions", () => {
  const html = block({ duplicate: true });
  assert.doesNotMatch(html, /data-news-id=/);
  assert.equal((html.match(/tabindex="-1"/g) ?? []).length, 4);
});
