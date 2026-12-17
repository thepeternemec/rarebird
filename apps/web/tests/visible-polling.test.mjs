import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import test from "node:test";
import ts from "typescript";
import * as contracts from "@rarebird/contracts";
const require = createRequire(import.meta.url);
function load(path, stubs = {}) {
  const source = readFileSync(new URL(path, import.meta.url), "utf8");
  const { outputText } = ts.transpileModule(source, { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 } });
  const module = { exports: {} };
  new Function("require", "module", "exports", outputText)(name => stubs[name] ?? require(name), module, module.exports);
  return module.exports;
}
const { startVisiblePolling } = load("../lib/visible-polling.ts");
const { publicSnapshotUrl } = load("../lib/public-snapshot-url.ts");
const { attentionFixture } = load("../e2e/attention-fixtures.ts");
const flush = async () => { for (let i = 0; i < 8; i++) await Promise.resolve(); };
function clock() {
  let now = 0, sequence = 0;
  const timers = new Map(), listeners = new Set();
  const visibility = { hidden: false, addEventListener: (_, fn) => listeners.add(fn), removeEventListener: (_, fn) => listeners.delete(fn) };
  const environment = { now: () => now, setTimer: (fn, ms) => { const id = ++sequence; timers.set(id, { at: now + ms, fn }); return id; }, clearTimer: id => timers.delete(id), visibility };
  return { environment, timers, listeners, get now() { return now; }, visible(value) { visibility.hidden = !value; for (const fn of listeners) fn(); }, async advance(ms) {
    const end = now + ms;
    await flush();
    for (;;) {
      const next = [...timers].filter(([, timer]) => timer.at <= end).sort((a, b) => a[1].at - b[1].at)[0];
      if (!next) break;
      now = next[1].at; timers.delete(next[0]); next[1].fn(); await flush();
    }
    now = end; await flush();
  } };
}

test("one timer replaces colliding interval and feed-expiry refreshes", async () => {
  const time = clock(); let reads = 0;
  const stop = startVisiblePolling(async () => { reads++; return time.now + 60000; }, { intervalMs: 60000, environment: time.environment });
  await flush(); assert.equal(reads, 1); assert.equal(time.timers.size, 1);
  await time.advance(60060); assert.equal(reads, 2); assert.equal(time.timers.size, 1);
  await time.advance(60000); assert.equal(reads, 3);
  stop(); assert.equal(time.timers.size, 0); assert.equal(time.listeners.size, 0);
});
test("earlier assessment expiry replaces the minute timer instead of adding another", async () => {
  const time = clock(); let reads = 0;
  const stop = startVisiblePolling(async () => { reads++; return reads === 1 ? 9000 : time.now + 60000; }, { intervalMs: 60000, environment: time.environment });
  await time.advance(9100); assert.equal(reads, 2);
  await time.advance(51000); assert.equal(reads, 2, "old minute timer was removed");
  stop();
});
test("hidden pages stop timers, and a fresh visibility return does not refetch", async () => {
  const time = clock(); let reads = 0;
  const stop = startVisiblePolling(async () => { reads++; }, { intervalMs: 60000, environment: time.environment });
  await time.advance(10000); time.visible(false); assert.equal(time.timers.size, 0);
  time.visible(true); await flush(); assert.equal(reads, 1);
  time.visible(false); await time.advance(180000); assert.equal(reads, 1);
  time.visible(true); await flush(); assert.equal(reads, 2);
  stop();
});
test("provider clocks schedule after cache expiry rather than prematurely at request-start cadence", async () => {
  const time = clock(); let reads = 0, finish;
  const stop = startVisiblePolling(async () => {
    reads++; if (reads === 1) await new Promise(resolve => { finish = resolve; });
    return 125000; // Provider fetch finished at 5s; its original 120s TTL expires at 125s.
  }, { intervalMs: 120000, intervalFromCompletion: true, environment: time.environment });
  await time.advance(5000); finish(); await flush();
  await time.advance(115000); assert.equal(reads, 1);
  await time.advance(4999); assert.equal(reads, 1);
  await time.advance(1); assert.equal(reads, 2); stop();
});

test("inflight reads never overlap and cleanup aborts without scheduling another read", async () => {
  const time = clock(); let reads = 0, signal, finish;
  const stop = startVisiblePolling(next => { reads++; signal = next; return new Promise(resolve => { finish = resolve; }); }, { intervalMs: 60000, environment: time.environment });
  time.visible(false); time.visible(true); await time.advance(120000); assert.equal(reads, 1);
  stop(); assert.equal(signal.aborted, true); finish(); await flush(); assert.equal(time.timers.size, 0);
});
test("already-expired and failed responses retry at the normal cadence, never a tight loop", async () => {
  for (const reject of [false, true]) {
    const time = clock(); let reads = 0;
    const stop = startVisiblePolling(async () => { reads++; if (reject) throw new Error("offline"); return time.now - 1; }, { intervalMs: 60000, environment: time.environment });
    await time.advance(59000); assert.equal(reads, 1);
    await time.advance(1000); assert.equal(reads, 2); stop();
  }
});
test("only same-deployment anonymous reads use the cache facade; explicit refresh and custom APIs stay canonical", () => {
  assert.equal(publicSnapshotUrl("/api", "/v2/attention?limit=3"), "/api/public/snapshots/attention?limit=3");
  assert.equal(publicSnapshotUrl("https://app.test/api", "/v2/stock-screener", false, "https://app.test"), "/api/public/snapshots/stock-screener");
  assert.equal(publicSnapshotUrl("https://other.test/api", "/v2/attention", false, "https://app.test"), "https://other.test/api/v2/attention");
  for (const path of ["/v2/research", "/v2/typesafe-data", "/v2/collection"]) assert.equal(publicSnapshotUrl("/api", path), "/api" + path);
  assert.equal(publicSnapshotUrl("/api", "/v2/attention?limit=3", true), "/api/v2/attention?limit=3");
  assert.equal(publicSnapshotUrl("/api", "/v2/markets"), "/api/public/snapshots/markets");
  assert.equal(publicSnapshotUrl("/api", "/v2/markets", true), "/api/v2/markets");
});
test("stock reader replaces its minute timer with an aged scan or earlier alert deadline", async () => {
  const originalWindow = globalThis.window, originalFetch = globalThis.fetch;
  globalThis.window = { location: { origin: "https://app.test" }, setInterval };
  const effects = []; let reader, cleanup;
  try {
    const { useStockScreen } = load("../components/site/use-stock-screen.ts", {
      react: { useState: initial => [initial, () => {}], useCallback: fn => fn, useEffect: fn => effects.push(fn) },
      "@/lib/public-snapshot-url": { publicSnapshotUrl }, "@/lib/visible-polling": { startVisiblePolling: fn => { reader = fn; return () => {}; } }, "./content": { API_BASE: "/api" },
    });
    const now = Date.now(), payload = { source: { last_scan_at: new Date(now - 40000).toISOString() }, coverage: [], recent: [], active: [] };
    globalThis.fetch = async () => Response.json(payload);
    useStockScreen(); cleanup = effects[0]();
    assert.equal(await reader(new AbortController().signal, true), now + 50000);
    payload.active.push({ valid_until: new Date(now + 20000).toISOString(), expires_at: new Date(now + 40000).toISOString() });
    assert.equal(await reader(new AbortController().signal, false), now + 20000);
  } finally { cleanup?.(); globalThis.window = originalWindow; globalThis.fetch = originalFetch; }
});

test("shared attention reader omits credentials, rejects wrong-class rows and bypasses cache for a manual refresh", async () => {
  const originalWindow = globalThis.window, originalFetch = globalThis.fetch;
  globalThis.window = { location: { origin: "https://app.test" }, setInterval };
  try {
    for (const revision of [0, 1]) {
      const states = [], effects = []; let reader, cleanup;
      const { useAttentionFeed } = load("../components/site/use-attention-feed.ts", {
        react: { useState: initial => { const index = states.length; states.push(initial); return [initial, value => { states[index] = value; }]; }, useEffect: fn => effects.push(fn) },
        "@rarebird/contracts/attention-assessment": contracts, "@/lib/public-snapshot-url": { publicSnapshotUrl },
        "@/lib/visible-polling": { startVisiblePolling: fn => { reader = fn; return () => {}; } }, "./content": { API_BASE: "/api" },
      });
      let request;
      globalThis.fetch = async (url, options) => { request = { url, options }; return Response.json(attentionFixture()); };
      useAttentionFeed("equity", revision); cleanup = effects[0]();
      try {
        await reader(new AbortController().signal, true);
        assert.equal(request.url, revision ? "/api/v2/attention?asset=equity&limit=10" : "/api/public/snapshots/attention?asset=equity&limit=10");
        assert.equal(request.options.credentials, "omit"); assert.equal(request.options.cache, undefined); assert.equal(states[1], false); assert.ok(states[0]?.ranking.length);
        globalThis.fetch = async () => Response.json(attentionFixture("crypto"));
        await reader(new AbortController().signal, false); assert.equal(states[0], null); assert.equal(states[1], true);
      } finally { cleanup(); }
    }
  } finally { globalThis.window = originalWindow; globalThis.fetch = originalFetch; }
});
