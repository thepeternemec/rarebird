import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import test from "node:test";
import ts from "typescript";
import * as contracts from "@rarebird/contracts";
import { createElement as h } from "react";
import { renderToStaticMarkup } from "react-dom/server";

const base = new URL("../", import.meta.url);
const read = path => readFileSync(new URL(path, base), "utf8");
const require = createRequire(import.meta.url);
function load(path, stubs = {}) {
  const { outputText } = ts.transpileModule(read(path), { compilerOptions: {
    module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022, jsx: ts.JsxEmit.ReactJSX,
  } });
  const module = { exports: {} };
  new Function("module", "exports", "require", outputText)(module, module.exports, name => {
    if (Object.hasOwn(stubs, name)) return stubs[name];
    if (name === "@rarebird/contracts") return contracts;
    if (name.endsWith(".css")) return {};
    if (name.startsWith("@/lib/")) return load("lib/" + name.slice(6) + ".ts", stubs);
    if (name.startsWith("./")) return load("lib/" + name.slice(2) + ".ts", stubs);
    return require(name);
  });
  return module.exports;
}

test("public landing has no embedded question form", () => {
  assert.doesNotMatch(read("app/(site)/page.tsx"), /ResearchQuestion|research-question/);
});

test("the app removes question entry points while preserving selected-asset evidence", () => {
  const source = read("components/site/market-terminal.tsx");
  assert.doesNotMatch(source, /ResearchQuestion|research-question|ask-rarebird/);
  assert.match(source, /<MarketSpotlightPanel\b/);
  assert.match(source, /<TraderEvidencePanel\b[^>]*key=\{asset\.beat_id\}[^>]*asset=\{asset\}/);
  assert.match(source, /workspaceAssetHref\(item\.beat_id\)/);
});

test("the research guide links to attention and preserves agent and REST question research", () => {
  const source = read("app/(site)/docs/try/page.tsx");
  assert.doesNotMatch(source, /ResearchQuestion|research-question/);
  const wrapper = ({ children }) => h("div", null, children);
  const page = load("app/(site)/docs/try/page.tsx", {
    "@/lib/seo": load("lib/seo.ts"),
    "@/components/site/copy-button": { default: () => null },
    "@/components/site/docs-article": { default: wrapper, DocsSection: wrapper },
    "@/components/site/public-page": {
      InsetPanel: wrapper, TerminalPanel: wrapper, WorkflowRibbon: () => null,
      PageButton: ({ href, children }) => h("a", { href }, children),
    },
  });
  const html = renderToStaticMarkup(h(page.default));
  assert.match(html, /href="\/app\/stocks#market-attention"/);
  assert.match(html, /href="\/app\/crypto#market-attention"/);
  assert.match(html, /rarebird_research/);
  assert.match(html, /api\/v3\/research/);
  assert.doesNotMatch(html, /<textarea\b|<form\b|ask-rarebird|Open Ask Rarebird|Ask inside the market workspace/);
});

test("legacy Ask bookmarks open market attention and retain exact stock, crypto and ambiguous scope", async () => {
  const page = load("app/(site)/ask/page.tsx", {
    "next/navigation": { permanentRedirect: href => { throw new Error("redirect:" + href); } },
  });
  const cases = [
    [{}, "/app/stocks#market-attention"],
    [{ ticker: "NVDA" }, "/app/stocks?beat=b_bb964843350e#market-attention"],
    [{ beat_id: "b_06c91290de1c" }, "/app/crypto?beat=b_06c91290de1c#market-attention"],
    [{ ticker: "BTC", market: "crypto" }, "/app/crypto?beat=b_06c91290de1c#market-attention"],
    [{ ticker: "SUI" }, "/app/stocks?q=SUI#market-attention"],
    [{ beat: "b_bb964843350e", q: "NVIDIA" }, "/app/stocks?beat=b_bb964843350e&q=NVIDIA#market-attention"],
    [{ coin: "bitcoin" }, "/app/crypto?coin=bitcoin#market-attention"],
    [{ market: "crypto", q: "Bitcoin" }, "/app/crypto?market=crypto&q=Bitcoin#market-attention"],
  ];
  for (const [query, expected] of cases) {
    await assert.rejects(page.default({ searchParams: Promise.resolve(query) }), error => error.message === "redirect:" + expected, JSON.stringify(query));
  }
});
