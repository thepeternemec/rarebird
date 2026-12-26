import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import ts from "typescript";
import { createHash } from "node:crypto";
function loadLib(name, dependencies = {}) {
  const text = readFileSync(new URL("../lib/" + name + ".ts", import.meta.url), "utf8");
  const exports = {};
  const code = ts.transpileModule(text, { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 } }).outputText;
  new Function("exports", "require", code)(exports, key => dependencies[key]);
  return exports;
}
const targets = loadLib("../../api/src/lib/kalshi-targets", { "node:crypto": { createHash } });
const home = loadLib("home-polymarket", { "./prediction-evidence": loadLib("prediction-evidence") });

const source = readFileSync(new URL("../app/api/markets/route.ts", import.meta.url), "utf8");
const compiled = ts.transpileModule(source, { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 } }).outputText;
let apiStub = null;
const mode = { kalshi: true, minuteOdds: false };
const component = { exports: {} };
new Function("module", "exports", "require", compiled)(component, component.exports, name => {
  if (name === "@/lib/home-polymarket") return home;
  if (name.endsWith("/deployment-mode.json")) return { default: mode };
  if (name === "next/server") return { NextResponse: { json: (body, init) => init?.headers ? { body, status: init?.status ?? 200, headers: init.headers } : { body, status: init?.status ?? 200 } } };
  if (name === "@/lib/kalshi-match") return loadLib("kalshi-match", {
    "@rarebird/api": targets, "node:crypto": { createHash }, "./paired-odds": loadLib("paired-odds", {
      "./home-polymarket": home, "./compare-odds": loadLib("compare-odds", { "./home-polymarket": home }),
    }),
  });
  if (name === "@rarebird/api" && apiStub) return { ...targets, ...apiStub };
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

test("the minute snapshot survives a main snapshot outage without an extra exchange read", async () => {
  const prior = { fetch: global.fetch, env: process.env.VERCEL_ENV };
  const now = Date.now(), at = delta => new Date(now + delta).toISOString();
  const generated_at = at(-8000);
  const good = { symbol: "ETH", valid_until: at(7000) };
  let minuteReads = 0, calls = 0;
  try {
    mode.minuteOdds = true;
    process.env.VERCEL_ENV = "production";
    apiStub = { kalshiEnabled: () => true, minuteOddsEnabled: () => true, streamEnabled: () => true,
      readMemory: async () => { throw new Error("offline"); },
      readMinuteOdds: async () => {
        minuteReads++;
        return { generated_at, crypto: [good, { symbol: "SOL", valid_until: at(-1) }] };
      } };
    global.fetch = async () => { calls++; throw new Error("offline"); };
    const result = await component.exports.GET(request(""));
    assert.equal(result.status, 200);
    assert.equal(result.body.kalshi.crypto_minute, true);
    assert.equal(result.body.kalshi.crypto_stream, true);
    assert.equal(result.body.kalshi.crypto_generated_at, generated_at);
    assert.deepEqual(result.body.kalshi.crypto, [good]);
    assert.equal(calls, 1);
    await component.exports.GET(request("?view=home"));
    assert.equal(minuteReads, 1);
  } finally {
    mode.minuteOdds = false;
    global.fetch = prior.fetch;
    apiStub = null;
    if (prior.env === undefined) delete process.env.VERCEL_ENV;
    else process.env.VERCEL_ENV = prior.env;
  }
});

test("Kalshi uses one shared snapshot, the original Gamma timestamp and no extra provider calls", async () => {
  const prior = { fetch: global.fetch, env: process.env.VERCEL_ENV, ui: process.env.RAREBIRD_HYPERLIQUID_UI };
  const time = Date.now(), at = offset => new Date(time + offset).toISOString();
  const question = "Will the test index exceed $80?", rules = "The test index must exceed $80 at 14:00 UTC.";
  const row = { ticker: "KXINDEX-26-T80", event_ticker: "KXINDEX-26", title: question, yes_sub_title: "Yes",
    yes_bid: 49, yes_ask: 52, observed_at: at(-61000), valid_until: at(15000), close_time: at(3600000),
    rules_primary: rules, rules_secondary: "", href: "https://kalshi.com/markets/kxindex/index/kxindex-26" };
  const kalshi = { status: "partial", markets: [row], generated_at: at(-60000), valid_until: at(15000) };
  let reads = 0, calls = 0;
  let date = new Date(time - 50000).toUTCString();
  try {
    process.env.VERCEL_ENV = "production";
    process.env.RAREBIRD_HYPERLIQUID_UI = "true";
    apiStub = { kalshiEnabled: () => true, pruneKalshi: s => s, readMemory: async () => { reads++; return { kalshi }; },
      hyperliquidWorkspaceSnapshot: () => saved() };
    global.fetch = async url => {
      calls++;
      assert.match(url, /^https:\/\/gamma-api\.polymarket\.com\//);
      return Response.json([{ id: "p", slug: "index", active: true, closed: false, acceptingOrders: true, archived: false,
        outcomes: ["Yes", "No"], outcomePrices: [.5, .5], question, description: rules, updatedAt: at(-51000), bestAsk: .51, bestBid: .49, endDate: row.close_time,
      }], { headers: { date } });
    };
    const response = await component.exports.GET(request("?include=hyperliquid"));
    assert.equal(reads, 1);
    assert.equal(calls, 1);
    assert.equal(response.body.generated_at, new Date(date).toISOString());
    assert.equal(response.body.markets[0].kalshi_match.ticker, row.ticker);
    assert.equal(response.body.sources.kalshi.status, "partial");
    assert.equal(response.body.hyperliquid.status, "ready");
    assert.ok(Number(response.headers["Cache-Control"].match(/s-maxage=(\d+)/)?.[1]) <= 15);
    date = new Date(time - 310000).toUTCString();
    const stale = await component.exports.GET(request(""));
    assert.ok(!stale.body.markets[0].kalshi_match);
    const home = await component.exports.GET(request("?view=home"));
    assert.ok(!home.body.kalshi);
    assert.equal(reads, 2);
    global.fetch = async () => { throw new Error("offline"); };
    const result = await component.exports.GET(request(""));
    assert.equal(result.status, 200);
    assert.equal(result.body.kalshi.markets.length, 1);
    assert.equal(result.body.polymarket.status, "unavailable");
    assert.deepEqual(result.body.markets, []);
    // The independently collected direction snapshot survives a general Gamma outage.
    kalshi.markets = [];
    kalshi.crypto = [{ symbol: "ETH", valid_until: at(8000) }];
    const cryptoOnly = await component.exports.GET(request(""));
    assert.equal(cryptoOnly.status, 200);
    assert.deepEqual(cryptoOnly.body.kalshi.crypto, kalshi.crypto);
    assert.ok(Number(cryptoOnly.headers["Cache-Control"].match(/s-maxage=(\d+)/)?.[1]) <= 8);
  } finally {
    global.fetch = prior.fetch;
    apiStub = null;
    for (const [key, value] of [["VERCEL_ENV", prior.env], ["RAREBIRD_HYPERLIQUID_UI", prior.ui]])
      if (value === undefined) delete process.env[key]; else process.env[key] = value;
  }
});

test("three reviewed events use one shared batch, independent quote clocks and no per-outcome fanout", async () => {
  const prior = { fetch: global.fetch, env: process.env.VERCEL_ENV };
  const time = Date.now(), at = offset => new Date(time + offset).toISOString();
  // Public settlement terms only. Prices below are offline fixtures.
  const terms = JSON.parse(readFileSync(new URL("./kalshi-terms.json", import.meta.url), "utf8"));
  const books = terms.map(({ kalshi }) => ({ ...kalshi, yes_ask: 46, yes_bid: 44, observed_at: at(-61000),
    valid_until: at(61000), href: "https://kalshi.com/markets/test/test/test" }));
  const rows = terms.map(({ gamma }) => ({ ...gamma, bestAsk: .51, bestBid: .49, outcomes: ["Yes", "No"],
    outcomePrices: [.5, .5], updatedAt: at(-68000), active: true, closed: false, acceptingOrders: true, archived: false }));
  const targetedDate = new Date(time - 50000).toUTCString();
  let requests = [], fail = false, change = false;
  try {
    process.env.VERCEL_ENV = "production";
    apiStub = { kalshiEnabled: () => true, pruneKalshi: s => s, boundedFetch: fn => fn,
      readMemory: async () => ({ kalshi: { status: "partial", markets: books, valid_until: at(61000), generated_at: at(-60000) } }) };
    global.fetch = async (url, init) => {
      requests.push({ url: new URL(url), init });
      const ids = new URL(url).searchParams.getAll("id");
      if (!ids.length) return Response.json([rows[0]], { headers: { date: new Date(time - 60000).toUTCString() } });
      if (fail) return new Response(null, { status: 429 });
      return Response.json(change ? [
        { ...rows[0], description: "Different settlement" }, { ...rows[1], groupItemTitle: "Someone else" },
        { ...rows[2], events: [{ slug: "presidential-election-winner-2028" }] },
      ] : rows, { headers: { date: targetedDate } });
    };
    const result = await component.exports.GET(request(""));
    assert.equal(requests.length, 2);
    assert.deepEqual(requests[1].url.searchParams.getAll("id"), targets.targetIds);
    assert.equal(requests[1].init.next.revalidate, 300);
    assert.equal(requests[0].init.headers["x-rarebird-snapshot"], requests[1].init.headers["x-rarebird-snapshot"]);
    assert.equal(result.body.markets.length, 3);
    for (const [i, market] of result.body.markets.entries()) {
      assert.equal(market.kalshi_match.ticker, books[i].ticker);
      assert.equal(market.poly_observed_at, new Date(targetedDate).toISOString());
      assert.match(market.kalshi_rule_note, /suspension|cancellation/);
    }
    change = true;
    const drift = await component.exports.GET(request(""));
    assert.ok(!drift.body.markets.some(m => m.kalshi_match));
    fail = true;
    const fallback = await component.exports.GET(request(""));
    assert.equal(fallback.body.markets.length, 1);
    assert.equal(fallback.body.markets[0].kalshi_match.ticker, books[0].ticker);
    assert.equal(requests.length, 6);
  } finally {
    global.fetch = prior.fetch;
    apiStub = null;
    if (prior.env === undefined) delete process.env.VERCEL_ENV; else process.env.VERCEL_ENV = prior.env;
  }
});
