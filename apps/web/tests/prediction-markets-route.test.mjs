import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import ts from "typescript";
function loadLib(name, dependencies = {}) {
  const text = readFileSync(new URL("../lib/" + name + ".ts", import.meta.url), "utf8");
  const exports = {};
  const code = ts.transpileModule(text, { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 } }).outputText;
  new Function("exports", "require", code)(exports, key => dependencies[key]);
  return exports;
}
const home = loadLib("home-polymarket", { "./prediction-evidence": loadLib("prediction-evidence") });

const source = readFileSync(new URL("../app/api/markets/route.ts", import.meta.url), "utf8");
const compiled = ts.transpileModule(source, { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 } }).outputText;
let apiStub = null;
const component = { exports: {} };
new Function("module", "exports", "require", compiled)(component, component.exports, name => {
  if (name === "@/lib/home-polymarket") return home;
  if (name === "next/server") return { NextResponse: { json: (body, init) => init?.headers ? { body, status: init?.status ?? 200, headers: init.headers } : { body, status: init?.status ?? 200 } } };
  if (name === "@rarebird/api" && apiStub) return apiStub;
  assert.fail(`Unexpected runtime import: ${name}`);
});

test("cached bounded Gamma response retains parent event identity without per-contract lookups", async () => {
  const original = global.fetch, calls = [];
  try {
    global.fetch = async (...args) => {
      calls.push(args);
      return { ok: true, json: async () => [
        { id: "test-m1", question: "TEST ONLY Bitcoin question", slug: "specific-contract", events: [{ slug: "parent-event" }], outcomes: '["Yes","No"]', outcomePrices: '["0.6","0.4"]' },
        { id: "test-m2", question: "TEST ONLY no parent", slug: "market-only", events: [null, { slug: 123 }, { slug: "" }], outcomes: ["Yes", "No"], outcomePrices: [.2, .8] },
        { id: "test-m3", question: "TEST ONLY missing events", slug: "missing-events", outcomes: ["Yes", "No"], outcomePrices: [.5, .5] },
      ] };
    };
    const result = await component.exports.GET(new Request("https://www.rarebird.network/api/markets"));
    assert.equal(result.status, 200);
    assert.equal(calls.length, 1);
    assert.match(calls[0][0], /limit=200&closed=false&order=volume24hr&ascending=false/);
    assert.equal(calls[0][1].next.revalidate, 300);
    assert.deepEqual(result.body.markets.map(row => [row.slug, row.event_slug]), [["specific-contract", "parent-event"], ["market-only", null], ["missing-events", null]]);
    assert.deepEqual(result.body.markets[0].outcomes, [{ name: "Yes", price: .6 }, { name: "No", price: .4 }]);
  } finally { global.fetch = original; }
});

test("unavailable Gamma response remains an honest error, not fabricated links", async () => {
  const original = global.fetch;
  try {
    global.fetch = async () => ({ ok: false });
    assert.deepEqual(await component.exports.GET(new Request("https://www.rarebird.network/api/markets")), { status: 502, body: { error: "polymarket_unavailable" } });
  } finally { global.fetch = original; }
});

const request = query => new Request("https://www.rarebird.network/api/markets" + query);
const saved = (now = Date.now()) => ({ version: 1, venue: "hyperliquid", status: "ready", generated_at: new Date(now).toISOString(),
  valid_until: new Date(now + 60_000).toISOString(), source: { name: "Hyperliquid public info API", url: "https://api.hyperliquid.xyz/info",
    outcomes_url: "https://app.hyperliquid.xyz/outcomes", documentation_url: "https://hyperliquid.gitbook.io/hyperliquid-docs/for-developers/api/info-endpoint", read_only: true },
  notes: [], coverage: { scope: "TEST ONLY", bounded: true, contracts: 0, contexts: 0 }, perps: [], contracts: [],
  diagnostics: { requests: 2, bytes: 100, duration_ms: 5, dropped_rows: 0 } });

test("combined opt-in read keeps one shared Gamma request and isolates Hyperliquid data and status", async () => {
  const original = { fetch: global.fetch, ui: process.env.RAREBIRD_HYPERLIQUID_UI };
  const calls = [], now = Date.now();
  try {
    process.env.RAREBIRD_HYPERLIQUID_UI = "true";
    apiStub = { readMemory: async () => ({}), hyperliquidWorkspaceSnapshot: () => saved(now) };
    global.fetch = async (...args) => { calls.push(args); return { ok: true, json: async () => [{ id: "m1", question: "TEST ONLY question", slug: "m1", outcomes: '["Yes","No"]', outcomePrices: '["0.5","0.5"]' }] }; };
    const result = await component.exports.GET(request("?include=hyperliquid"));
    assert.equal(result.status, 200); assert.equal(calls.length, 1); assert.equal(calls[0][0].includes("limit=200&closed=false"), true);
    assert.equal(calls[0][1].next.revalidate, 300); assert.equal(result.body.markets.length, 1);
    assert.equal(result.body.hyperliquid.status, "ready"); assert.equal(result.body.sources.hyperliquid.status, "ready");
    assert.match(result.headers["Cache-Control"], /s-maxage=30/);
    assert.equal(result.body.source_url, calls[0][0]);
  } finally { global.fetch = original.fetch; if (original.ui === undefined) delete process.env.RAREBIRD_HYPERLIQUID_UI; else process.env.RAREBIRD_HYPERLIQUID_UI = original.ui; apiStub = null; }
});

test("combined reads preserve the healthy venue through either upstream failure", async () => {
  const original = { fetch: global.fetch, ui: process.env.RAREBIRD_HYPERLIQUID_UI };
  try {
    process.env.RAREBIRD_HYPERLIQUID_UI = "true";
    apiStub = { readMemory: async () => ({}), hyperliquidWorkspaceSnapshot: () => saved() };
    global.fetch = async () => { throw new Error("gamma unavailable"); };
    const hyperOnly = await component.exports.GET(request("?include=hyperliquid"));
    assert.equal(hyperOnly.status, 200); assert.deepEqual(hyperOnly.body.markets, []); assert.equal(hyperOnly.body.sources.polymarket.status, "unavailable");
    assert.equal(hyperOnly.body.hyperliquid.status, "ready");
    apiStub = { readMemory: async () => ({}), hyperliquidWorkspaceSnapshot: () => null };
    global.fetch = async () => ({ ok: true, json: async () => [{ id: "m1", question: "TEST ONLY question", slug: "m1", outcomes: '["Yes","No"]', outcomePrices: '["0.5","0.5"]' }] });
    const polyOnly = await component.exports.GET(request("?include=hyperliquid"));
    assert.equal(polyOnly.status, 200); assert.equal(polyOnly.body.markets.length, 1); assert.equal(polyOnly.body.sources.polymarket.status, "ready");
    assert.equal(polyOnly.body.hyperliquid.status, "unavailable"); assert.equal(polyOnly.body.sources.hyperliquid.status, "unavailable");
    assert.match(polyOnly.body.hyperliquid.notes[0], /No provider was called/);
  } finally { global.fetch = original.fetch; if (original.ui === undefined) delete process.env.RAREBIRD_HYPERLIQUID_UI; else process.env.RAREBIRD_HYPERLIQUID_UI = original.ui; apiStub = null; }
});

test("the UI flag gates the combined block and baseline responses keep their exact shape", async () => {
  const original = { fetch: global.fetch, ui: process.env.RAREBIRD_HYPERLIQUID_UI };
  let snapshots = 0;
  try {
    delete process.env.RAREBIRD_HYPERLIQUID_UI;
    apiStub = { readMemory: async () => { snapshots++; return {}; }, hyperliquidWorkspaceSnapshot: () => saved() };
    global.fetch = async () => ({ ok: true, json: async () => [] });
    const off = await component.exports.GET(request("?include=hyperliquid"));
    assert.deepEqual(Object.keys(off.body).sort(), ["count", "generated_at", "markets", "source", "source_url"]);
    assert.equal(snapshots, 0);
    process.env.RAREBIRD_HYPERLIQUID_UI = "true";
    const baseline = await component.exports.GET(request(""));
    assert.deepEqual(Object.keys(baseline.body).sort(), ["count", "generated_at", "markets", "source", "source_url"]);
    assert.equal(snapshots, 0);
  } finally { global.fetch = original.fetch; if (original.ui === undefined) delete process.env.RAREBIRD_HYPERLIQUID_UI; else process.env.RAREBIRD_HYPERLIQUID_UI = original.ui; apiStub = null; }
});

test("home projection keeps one cached Gamma read, caps the cards and expires with the saved venue", async () => {
  const original = { fetch: global.fetch, ui: process.env.RAREBIRD_HYPERLIQUID_UI };
  let reads = 0, calls = 0;
  try {
    process.env.RAREBIRD_HYPERLIQUID_UI = "true";
    const snapshot = { ...saved(), valid_until: new Date(Date.now() + 18000).toISOString() };
    apiStub = { readMemory: async () => { reads++; return {}; }, hyperliquidWorkspaceSnapshot: () => snapshot };
    global.fetch = async () => {
      calls++;
      return { ok: true, json: async () => Array.from({ length: 200 }, (_, id) => ({
        id, question: "Test", slug: "test-" + id, active: true, closed: id === 199, volume24hr: id,
        description: "Not needed on the homepage", outcomes: ["Yes", "No"], outcomePrices: [.1, .9],
      })) };
    };
    const result = await component.exports.GET(request("?include=hyperliquid&view=home"));
    assert.deepEqual(result.body.markets.map(row => row.id), ["198", "197", "196", "195", "194", "193", "192", "191"]);
    assert.equal(result.body.count, 8);
    assert.equal(result.body.hyperliquid, snapshot);
    assert.equal("description" in result.body.markets[0], false);
    assert.ok(Number(result.headers["Cache-Control"].match(/s-maxage=(\d+)/)[1]) <= 18);
    assert.equal(reads, 1); assert.equal(calls, 1);
  } finally { global.fetch = original.fetch; if (original.ui === undefined) delete process.env.RAREBIRD_HYPERLIQUID_UI; else process.env.RAREBIRD_HYPERLIQUID_UI = original.ui; apiStub = null; }
});
