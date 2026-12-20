import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import test from "node:test";
import ts from "typescript";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";

const require = createRequire(import.meta.url);
function load(path, overrides = {}) {
  const source = readFileSync(new URL(path, import.meta.url), "utf8");
  const { outputText } = ts.transpileModule(source, { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022, jsx: ts.JsxEmit.ReactJSX } });
  const module = { exports: {} };
  new Function("module", "exports", "require", outputText)(module, module.exports, name => name in overrides ? overrides[name] : name.endsWith(".css") ? {} : require(name));
  return module.exports;
}
const contract = load("../../../packages/contracts/src/stock-attention.ts");
const overrides = {
  "@rarebird/contracts": contract,
  "next/link": { default: ({ children, scroll, ...props }) => createElement("a", props, children) },
  "@/lib/workspace-links": { workspaceAssetHref: id => `/app?market=equity&asset=${encodeURIComponent(id)}` },
  "./content": { API_BASE: "/api" },
  "./event-flow-data": { sourceHref(value) { try { return ["https:", "http:"].includes(new URL(value).protocol) ? value : undefined; } catch { return undefined; } } },
};
const ui = load("../components/site/stock-attention.tsx", overrides);
const now = Date.parse("2026-12-02T20:00:00.000Z");
function fixture(status = "ready", at = now) {
  const date = offset => new Date(at + offset).toISOString();
  return {
    status, asset: "equity", gates: { identity: .85, relevance: .7 }, generated_at: date(0), valid_until: date(60000), method: "asset-attention-v1",
    window: { start: date(-4 * 3600000), end: date(0), hours: 4, clock: "published_at" },
    ranking: [{ rank: 1, beat_id: "test-only-exact-stock", ticker: "TEST", label: "TEST ONLY Stock", score: 63.4, eligible_reports: 3, evidence_clusters: 2, suppressed_reports: 1, contributing_clusters: 2, source_count: 2, latest_source_at: date(-3600000), evidence: [
      { report_id: "test-report-1", title: "TEST ONLY strongest original headline", url: "https://example.com/test-only-report", source: "TEST ONLY Wire", published_at: date(-3600000), identity: .98, relevance: .95, novelty: .9, materiality: .8, product: .67032, recency_weight: Math.SQRT1_2, contribution: .474, cluster_reports: 2, model: "TEST-model", request_hash: "TEST-hash", scored_at: date(-3000000) },
      { report_id: "test-report-2", title: "TEST ONLY second cluster", url: "https://example.com/test-only-second", source: "TEST ONLY News", published_at: date(-7200000), identity: .9, relevance: .8, novelty: .7, materiality: .6, product: .3024, recency_weight: .5, contribution: .1512, cluster_reports: 1, model: "TEST-model", request_hash: "TEST-other-hash", scored_at: date(-3000000) },
    ] }],
    coverage: { catalog_assets: 1528, feed_rows_in_window: 3, feed_rows_ahead_of_cursor: 0, mapping_candidates: 3, complete_mappings: 3, pending_mappings: 0, failed_mappings: 0, incomplete_mappings: 0, excluded_mappings: 0, pending_comparisons: 0, failed_comparisons: 0, grouping_truncated: false, eligible_mappings: 3, ranked_stocks: 1, returned_stocks: 1, mapping_limit: 500, truncated: false, worker_last_success_at: date(-60000), worker_status: "ok", worker_fresh: true, latest_source_at: date(-3600000) },
    limitations: ["TEST ONLY fixture limitation"],
  };
}
const render = (data, extra = {}) => renderToStaticMarkup(createElement(ui.StockAttentionPanel, { data, now, ...extra }));

test("attention fixtures validate through the shared contract, including every status and coverage gap", () => {
  for (const status of ["ready", "partial", "empty", "unavailable"]) {
    const data = fixture(status);
    if (status === "empty" || status === "unavailable") data.ranking = [];
    assert.equal(contract.StockAttentionResponseSchema.safeParse(data).success, true, status);
  }
  const data = fixture("partial"); data.coverage.feed_rows_ahead_of_cursor = 7;
  assert.equal(contract.StockAttentionResponseSchema.safeParse(data).success, true);
  for (const corrupt of [d => { d.ranking[0].score = 101; }, d => { d.ranking[0].evidence[0].recency_weight = null; }, d => { d.coverage.pending_mappings = -1; }, d => { delete d.coverage.feed_rows_ahead_of_cursor; }, d => { delete d.coverage.pending_comparisons; }, d => { d.coverage.failed_comparisons = -1; }, d => { d.coverage.grouping_truncated = "yes"; }, d => { d.valid_until = "invalid"; }]) {
    const invalid = fixture(); corrupt(invalid);
    assert.equal(contract.StockAttentionResponseSchema.safeParse(invalid).success, false);
  }
});

test("pure guard hides leaders at expiry, after a failed refresh, while loading and when unavailable", () => {
  const data = fixture();
  assert.equal(ui.stockAttentionView(data, false, false, now + 59999).ranking.length, 1);
  for (const [snapshot, failed, loading, at, state] of [
    [data, false, false, now + 60000, "stale"], [data, false, false, now + 60001, "stale"],
    [data, true, false, now, "unavailable"], [data, true, true, now, "unavailable"],
    [data, false, true, now, "loading"], [null, false, false, now, "unavailable"],
    [fixture("unavailable"), false, false, now, "unavailable"], [data, false, false, NaN, "stale"],
    [{ ...data, valid_until: "invalid" }, false, false, now, "stale"],
  ]) {
    const view = ui.stockAttentionView(snapshot, failed, loading, at);
    assert.equal(view.state, state); assert.deepEqual(view.ranking, []);
    const html = render(snapshot, { failed, loading, now: at });
    assert.doesNotMatch(html, /TEST ONLY Stock|TEST ONLY strongest|63\.4/);
  }
  assert.equal(ui.stockAttentionView(data, false, false, now).state, "ready", "a later successful fresh read can recover");
});

test("coverage gaps explicitly qualify usable rankings and empty partial processing is not an all-clear", () => {
  for (const patch of [{ pending_mappings: 2 }, { failed_mappings: 1 }, { incomplete_mappings: 1 }, { feed_rows_ahead_of_cursor: 4 }, { worker_fresh: false }, { truncated: true }, { pending_comparisons: 2 }, { failed_comparisons: 1 }, { grouping_truncated: true }]) {
    const data = fixture(); Object.assign(data.coverage, patch);
    const view = ui.stockAttentionView(data, false, false, now);
    assert.equal(view.state, "partial"); assert.equal(view.ranking.length, 1);
    assert.match(render(data), /Partial coverage/);
    data.ranking = [];
    assert.match(render(data), /not an all-clear/);
  }
  const data = fixture("partial"); data.coverage.feed_rows_ahead_of_cursor = 4; data.coverage.truncated = true;
  const html = render(data);
  assert.match(html, /4 feed rows ahead of catch-up cursor/); assert.match(html, /coverage truncated/); assert.match(html, /mapping scan limit 500/);
  assert.doesNotMatch(html, /truncated at 500 mappings|feed rows awaiting import/);
  assert.match(html, /some may already be priority-imported/);
  assert.match(html, /0 pending/); assert.match(html, /worker fresh \(ok\)/);
});

test("comparison gaps and grouping safety limits are explicit even when every mapping completed", () => {
  const data = fixture();
  Object.assign(data.coverage, { pending_comparisons: 3, failed_comparisons: 2, grouping_truncated: true });
  const html = render(data);
  assert.match(html, /3\/3 mappings complete/); assert.match(html, /0 pending/);
  assert.match(html, /3 comparisons pending/); assert.match(html, /2 comparisons failed/);
  assert.match(html, /grouping truncated \(CPU safety budget reached\)/);
  assert.match(html, /Partial coverage/); assert.match(html, /coverage truncated/);
  assert.doesNotMatch(html, /coverage not truncated/);
  assert.doesNotMatch(html, /truncated at \d+ mappings/);
});

test("strongest and additional evidence expose original scoring provenance in accessible disclosures", () => {
  const html = render(fixture());
  assert.match(html, /<details class="sa-more"><summary>Scoring provenance<\/summary>/);
  for (const value of ["TEST-model", "TEST-hash", "TEST-other-hash", "test-report-1", "test-report-2", "Request hash"]) assert.ok(html.includes(value), value);
  assert.match(html, /dateTime="2026-12-02T19:10:00.000Z"/i);
  assert.equal((html.match(/<summary>Scoring provenance<\/summary>/g) ?? []).length, 2);
});

test("empty, initial loading, unavailable and partial remain distinct without invented scores", () => {
  const empty = fixture("empty"); empty.ranking = [];
  assert.match(render(empty), /No qualifying stock attention/);
  assert.match(render(null, { loading: true }), /Loading attention/);
  assert.match(render(null), /Attention unavailable/);
  assert.doesNotMatch(render(null), /sa-score|0\.0\/100/);
  assert.equal(ui.stockAttentionView({ ...empty, status: "partial" }, false, false, now).state, "partial");
});

test("ranked markup links exact stock identity and original strongest evidence with measured factors", () => {
  const data = fixture(); data.ranking[0].evidence.reverse();
  const html = render(data);
  for (const text of ["Stocks · rolling 4 hours", "Market attention", "63.4", "/100", "2 clusters", "3 eligible reports", "2 sources", "Strongest evidence", "TEST ONLY strongest original headline", "TEST ONLY Wire", "0.980", "0.950", "0.900", "0.800", "0.670", "0.707", "0.474", "Product q", "Recency", "Contribution"]) assert.ok(html.includes(text), text);
  assert.match(html, /href="\/app\?market=equity&amp;asset=test-only-exact-stock"/);
  assert.match(html, /href="https:\/\/example.com\/test-only-report"/);
  assert.match(html, /dateTime="2026-12-02T19:00:00.000Z"/i);
  assert.ok(html.indexOf("TEST ONLY strongest original headline") < html.indexOf("TEST ONLY second cluster"));
});

test("a short list explains itself instead of leaving an empty strip", () => {
  const render_ = (n) => { const d = fixture(); d.ranking[0].rank = 1; d.coverage.eligible_mappings = 1; d.coverage.excluded_mappings = 61; d.coverage.mapping_candidates = 62; d.ranking = d.ranking.slice(0, n); return render(d); };
  const short = render_(1);
  assert.match(short, /Why this list is short/);
  assert.match(short, /1<\/strong> of 62 mapped headlines cleared the 0\.85 identity and 0\.70 relevance floors/);
  assert.match(short, /61 below the floor/);
  assert.match(short, /not a full-market scan/);
  const data = fixture(); for (let i = 0; i < 5; i++) data.ranking.push({ ...data.ranking[0], rank: i + 1, beat_id: `extra-${i}` });
  assert.doesNotMatch(render(data), /Why this list is short/);
  assert.doesNotMatch(render(data), /sa-quiet/);
});

test("accessible methodology states exact formula, gates, recency, cluster rule and limitations", () => {
  const html = render(fixture());
  assert.match(html, /<details class="sa-method"><summary>Methodology &amp; limitations<\/summary>/);
  for (const text of ["q = I * R * N * M", "recency = 2^(-age_hours/2)", "maximum report contribution", "100 * [s1 + (1-s1) * (.25*s2 + (1-.25*s2)*.125*s3)]", "I ≥ 0.85", "R ≥ 0.70", "not a calibrated probability", "buy recommendation", "not verified against comprehensive history", "do not start a worker or inference", "TEST ONLY fixture limitation", "valid until"]) assert.ok(html.includes(text), text);
});

test("executable source URLs never become clickable evidence links", () => {
  const data = fixture(); data.ranking[0].evidence[0].url = "javascript:alert(1)";
  const html = render(data);
  assert.doesNotMatch(html, /javascript:/); assert.match(html, /TEST ONLY strongest original headline/);
});

test("asset prices and reporting appear before the wider market feed, sharing the same refresh revision", () => {
  const source = readFileSync(new URL("../components/site/market-terminal.tsx", import.meta.url), "utf8");
  assert.match(source, /const attention = useAttentionFeed\(isStock \? "equity" : "crypto", revision, "expiry"\)/);
  assert.match(source, /<MarketSpotlightPanel \{\.\.\.screen\} asset=\{isStock \? "equity" : "crypto"\} \/>/);
  assert.ok(source.indexOf('<div className="tw-main-price">') < source.indexOf("<MarketSpotlightPanel "));
  assert.ok(source.indexOf("<TraderEvidencePanel ") < source.indexOf("<MarketSpotlightPanel "));
  assert.match(source, /href="#market-attention"/);
});

// Exercise the actual read effect without a browser or a new server.
test("read lifecycle validates responses, hides failed refreshes and cleans polling, timeout and visibility handlers", async () => {
  const original = { window: globalThis.window, document: globalThis.document, fetch: globalThis.fetch };
  const states = [], effects = [], timers = new Map(), listeners = new Map();
  let slot = 0, id = 0, fetchCount = 0, mode = "ready", capturedSignal;
  const react = require("react");
  const hooks = { ...react, useState(initial) { const index = slot++; if (!(index in states)) states[index] = initial; return [states[index], value => { states[index] = typeof value === "function" ? value(states[index]) : value; }]; }, useEffect(effect) { effects.push(effect); } };
  const attention = load("../components/site/stock-attention.tsx", { ...overrides, react: hooks });
  const tick = () => new Promise(resolve => setImmediate(resolve));
  let cleanup;
  try {
    globalThis.window = { setTimeout(fn, ms) { const key = ++id; timers.set(key, { fn, ms, interval: false }); return key; }, clearTimeout(key) { timers.delete(key); }, setInterval(fn, ms) { const key = ++id; timers.set(key, { fn, ms, interval: true }); return key; }, clearInterval(key) { timers.delete(key); } };
    globalThis.document = { hidden: false, addEventListener(name, fn) { listeners.set(name, fn); }, removeEventListener(name, fn) { if (listeners.get(name) === fn) listeners.delete(name); } };
    globalThis.fetch = async (url, options) => {
      fetchCount++; capturedSignal = options.signal;
      assert.equal(url, "/api/v2/attention?asset=equity&limit=10"); assert.equal(options.cache, "no-store");
      if (mode === "hang") return new Promise((resolve, reject) => options.signal.addEventListener("abort", () => reject(new Error("aborted")), { once: true }));
      if (mode === "fail") throw new Error("offline");
      return { ok: true, async json() { const data = fixture("ready", Date.now()); if (mode === "invalid") data.ranking[0].score = 150; return data; } };
    };
    attention.default({ revision: 0, asset: "equity" });
    cleanup = effects[0](); await tick();
    assert.equal(states[0].data.ranking.length, 1); assert.equal(states[1], false); assert.equal(states[2], false);
    slot = 0; effects.length = 0;
    const revised = attention.default({ revision: 1, asset: "equity" });
    assert.equal(revised.props.loading, true); assert.equal(revised.props.data, null, "a revision change hides the previous revision immediately");
    const clearExpiry = effects[1]();
    assert.ok([...timers.values()].some(timer => !timer.interval && timer.ms > 0 && timer.ms <= 60001), "snapshot expiry has a dedicated deadline, not only a polling check");
    clearExpiry();
    const poll = [...timers.values()].find(timer => timer.interval);
    assert.equal(poll.ms, 60000);
    mode = "fail"; await poll.fn();
    assert.equal(states[0].data, null); assert.equal(states[1], true);
    mode = "ready"; await poll.fn(); assert.equal(states[0].data.ranking.length, 1); assert.equal(states[1], false);
    mode = "invalid"; await poll.fn(); assert.equal(states[0].data, null); assert.equal(states[1], true);
    globalThis.document.hidden = true; const before = fetchCount; await poll.fn(); assert.equal(fetchCount, before);
    globalThis.document.hidden = false; mode = "hang"; const timedOut = poll.fn();
    const timeout = [...timers.values()].find(timer => !timer.interval && timer.ms === 12000);
    assert.ok(timeout); timeout.fn(); await timedOut;
    assert.equal(states[0].data, null); assert.equal(states[1], true, "request timeouts hide the ranking like other failed refreshes");
    const pending = poll.fn();
    cleanup(); cleanup = undefined; await pending;
    assert.equal(capturedSignal.aborted, true); assert.equal(timers.size, 0); assert.equal(listeners.size, 0);
  } finally {
    cleanup?.();
    for (const [key, value] of Object.entries(original)) { if (value === undefined) delete globalThis[key]; else globalThis[key] = value; }
  }
});
