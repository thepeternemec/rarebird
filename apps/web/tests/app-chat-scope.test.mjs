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

test("the app retains scoped research at the Ask anchor", () => {
  assert.match(read("components/site/market-terminal.tsx"), /<ResearchQuestion\b[^>]*beatIds=\{asset \? \[asset\.beat_id\]/);
  const ResearchQuestion = load("components/site/research-question.tsx", { "./research-request": {} }).default;
  const html = renderToStaticMarkup(h(ResearchQuestion, { compact: true, label: "NVIDIA", beatIds: ["b_bb964843350e"] }));
  assert.match(html, /id="ask-rarebird"/);
  assert.match(html, /aria-label="Ask Rarebird"/);
  assert.match(html, /<textarea\b/);
  assert.match(html, /ASK RAREBIRD · NVIDIA/);
});

test("the public research guide links to stock and crypto app questions instead of embedding chat", () => {
  const source = read("app/(site)/docs/try/page.tsx");
  assert.doesNotMatch(source, /ResearchQuestion|research-question/);
  const wrapper = ({ children }) => h("div", null, children);
  const page = load("app/(site)/docs/try/page.tsx", {
    "@/components/site/copy-button": { default: () => null },
    "@/components/site/docs-article": { default: wrapper, DocsSection: wrapper },
    "@/components/site/public-page": {
      InsetPanel: wrapper, TerminalPanel: wrapper, WorkflowRibbon: () => null,
      PageButton: ({ href, children }) => h("a", { href }, children),
    },
  });
  const html = renderToStaticMarkup(h(page.default));
  assert.match(html, /href="\/app\/stocks#ask-rarebird"/);
  assert.match(html, /href="\/app\/crypto#ask-rarebird"/);
  assert.doesNotMatch(html, /<textarea\b|<form\b|The browser above/);
});

test("legacy Ask bookmarks open app chat and retain exact stock, crypto and ambiguous scope", async () => {
  const page = load("app/(site)/ask/page.tsx", {
    "next/navigation": { permanentRedirect: href => { throw new Error("redirect:" + href); } },
  });
  const cases = [
    [{}, "/app/stocks#ask-rarebird"],
    [{ ticker: "NVDA" }, "/app/stocks?beat=b_bb964843350e#ask-rarebird"],
    [{ beat_id: "b_06c91290de1c" }, "/app/crypto?beat=b_06c91290de1c#ask-rarebird"],
    [{ ticker: "BTC", market: "crypto" }, "/app/crypto?beat=b_06c91290de1c#ask-rarebird"],
    [{ ticker: "SUI" }, "/app/stocks?q=SUI#ask-rarebird"],
    [{ beat: "b_bb964843350e", q: "NVIDIA" }, "/app/stocks?beat=b_bb964843350e&q=NVIDIA#ask-rarebird"],
    [{ coin: "bitcoin" }, "/app/crypto?coin=bitcoin#ask-rarebird"],
    [{ market: "crypto", q: "Bitcoin" }, "/app/crypto?market=crypto&q=Bitcoin#ask-rarebird"],
  ];
  for (const [query, expected] of cases) {
    await assert.rejects(page.default({ searchParams: Promise.resolve(query) }), error => error.message === "redirect:" + expected, JSON.stringify(query));
  }
});
