import assert from "node:assert/strict";
import { test } from "node:test";
import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import ts from "typescript";
import React from "react";
import { renderToStaticMarkup } from "react-dom/server";
const require = createRequire(import.meta.url);
function load(path, stubs = {}) { const { outputText } = ts.transpileModule(readFileSync(new URL(path, import.meta.url), "utf8"), { compilerOptions: { module: ts.ModuleKind.CommonJS, jsx: ts.JsxEmit.ReactJSX } }); const m = { exports: {} }; new Function("require", "module", "exports", outputText)(n => stubs[n] ?? require(n), m, m.exports); return m.exports; }
const sharing = load("../lib/discovery-sharing.ts");
test("share texts preserve assessment clock and keep commentary separate; destinations encode arbitrary text", () => {
 const text = sharing.findingShareText("SUI", "Evidence & uncertainty? #1", "2026-12-08T10:02:03Z", "Check supply & counterevidence");
 assert.match(text, /Assessed 2026-12-08 10:02 UTC/); assert.match(text, /My take: Check supply & counterevidence/); assert.match(text, /not a forecast/);
 const url = "https://www.rarebird.network/discoveries/" + "a".repeat(32), intents = sharing.shareIntents(url, text);
 for (const intent of Object.values(intents)) { const params = new URL(intent).searchParams; assert.equal(params.get("url"), url); assert.equal(params.get("text"), text); }
 assert.equal(sharing.safeEvidenceUrl("javascript:alert(1)"), undefined); assert.equal(sharing.safeEvidenceUrl("data:text/html,test"), undefined);
 assert.equal(sharing.assetSharePath({ beat_id: "b_crypto", asset: "crypto" }), "/app/crypto?beat=b_crypto#asset-window");
 const compact = sharing.findingShareText("NVDA", "🧠".repeat(400), "2026-12-08T10:02:03Z", "x".repeat(280), true);
 assert.ok(Array.from(compact).length + 24 <= 280); assert.ok(!compact.includes("\uFFFD"));
});
test("actual share controls render without navigator access during SSR and preserve hidden-copy keyboard rules", () => {
 const Component = load("../components/site/share-discovery.tsx", { "@/lib/discovery-sharing": sharing, "@/lib/seo": { SITE_ORIGIN: "https://www.rarebird.network" }, "./share-discovery.css": {} }).default;
 const html = renderToStaticMarkup(React.createElement(Component, { asset: { beat_id: "b_test", ticker: "SUI", label: "Sui", asset: "crypto" }, tabIndex: -1 }));
 assert.match(html, /aria-label="Share SUI asset view"/); assert.match(html, /tabindex="-1"/); assert.match(html, /<dialog/); assert.ok(!html.includes("twitter.com"), "outgoing links are prepared only after an explicit click");
});
