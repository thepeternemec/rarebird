import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import ts from "typescript";

const { outputText } = ts.transpileModule(readFileSync(new URL("../lib/workspace-watchlist.ts", import.meta.url), "utf8"), {
  compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
});
const module = { exports: {} };
new Function("module", "exports", outputText)(module, module.exports);
const { createWorkspaceWatchlistStore: createStore, workspaceWatchlistKey: keyFor, LEGACY_CRYPTO_WATCHLIST_KEY: legacy,
  CRYPTO_WATCHLIST_MIGRATION_KEY: marker, WATCHLIST_UNAVAILABLE_NOTICE: unavailable, WATCHLIST_MALFORMED_NOTICE: malformed,
  WATCHLIST_MIGRATION_NOTICE: migration, isWorkspaceWatchlistKey: relevantKey } = module.exports;
const key = keyFor("crypto");

function storage(initial = {}) {
  const values = new Map(Object.entries(initial)), writes = [];
  const result = {
    values, writes, blockRead: false, blockWrite: false, blockKey: null, ignoreKey: null,
    getItem(key) { if (result.blockRead) throw new Error("SecurityError"); return values.get(key) ?? null; },
    setItem(key, value) {
      if (result.blockWrite || result.blockKey === key) throw new Error("QuotaExceededError");
      writes.push([key, value]);
      if (result.ignoreKey !== key) values.set(key, value);
    },
    list(key) { return JSON.parse(values.get(key) ?? "[]"); },
  };
  return result;
}

test("merges both crypto lists once, preserves unknown IDs, and never resurrects an unsaved legacy coin", () => {
  const disk = storage({ [key]: '["ethereum","unavailable-canonical","bitcoin"]', [legacy]: '["bitcoin","legacy-only","bitcoin"]' });
  const store = createStore("crypto", () => disk);
  assert.deepEqual(store.refresh(), { saved: ["ethereum", "unavailable-canonical", "bitcoin", "legacy-only"], notice: null });
  assert.deepEqual(disk.list(key), store.getSnapshot().saved);
  assert.equal(disk.getItem(marker), "1");
  assert.equal(disk.writes[0][0], key, "canonical union is committed before its migration marker");
  assert.equal(disk.writes[1][0], marker);
  const backup = disk.getItem(legacy);
  store.toggle("bitcoin");
  assert.ok(!disk.list(key).includes("bitcoin"));
  const reload = createStore("crypto", () => disk);
  assert.deepEqual(reload.refresh().saved, ["ethereum", "unavailable-canonical", "legacy-only"]);
  assert.equal(disk.getItem(legacy), backup, "legacy backup is retained without being re-imported");
});

test("a failed canonical migration write never marks the legacy list migrated", () => {
  const disk = storage({ [key]: '["ethereum"]', [legacy]: '["bitcoin"]' });
  disk.blockKey = key;
  const store = createStore("crypto", () => disk);
  assert.deepEqual(store.refresh(), { saved: ["ethereum", "bitcoin"], notice: migration });
  assert.equal(disk.getItem(marker), null);
  assert.deepEqual(disk.list(key), ["ethereum"]);
  assert.deepEqual(store.toggle("bitcoin").saved, ["ethereum"], "unsave is still usable in memory");
  assert.deepEqual(store.toggle("solana").saved, ["ethereum", "solana"]);
  disk.blockKey = null;
  assert.deepEqual(store.refresh(), { saved: ["ethereum", "solana"], notice: null });
  assert.equal(disk.getItem(marker), "1");
  assert.deepEqual(createStore("crypto", () => disk).refresh().saved, ["ethereum", "solana"]);
});

test("a failed migration marker blocks persistent unsave until migration can finish safely", () => {
  const disk = storage({ [key]: '["ethereum"]', [legacy]: '["bitcoin"]' });
  disk.blockKey = marker;
  const store = createStore("crypto", () => disk);
  assert.equal(store.refresh().notice, migration);
  assert.deepEqual(disk.list(key), ["ethereum", "bitcoin"]);
  assert.deepEqual(store.toggle("bitcoin"), { saved: ["ethereum"], notice: migration });
  assert.deepEqual(disk.list(key), ["ethereum", "bitcoin"], "do not persist a removal that a future legacy merge could undo");
  disk.blockKey = null;
  store.refresh();
  assert.equal(disk.getItem(marker), "1");
  assert.deepEqual(createStore("crypto", () => disk).refresh().saved, ["ethereum"]);
});

test("blocked browser storage keeps all local star changes coherent and displays a notice", () => {
  const disk = storage({ [keyFor("equity")]: '["NVDA"]' });
  const store = createStore("equity", () => disk);
  store.refresh();
  disk.blockWrite = true;
  assert.deepEqual(store.toggle("AAPL"), { saved: ["NVDA", "AAPL"], notice: unavailable });
  assert.deepEqual(store.toggle("NVDA").saved, ["AAPL"]);
  assert.deepEqual(store.toggle("MSFT").saved, ["AAPL", "MSFT"]);
  assert.deepEqual(disk.list(keyFor("equity")), ["NVDA"]);
  disk.blockRead = true;
  assert.deepEqual(store.toggle("MSFT").saved, ["AAPL"]);
  disk.blockRead = false; disk.blockWrite = false;
  assert.deepEqual(store.refresh(), { saved: ["AAPL"], notice: null });
  assert.deepEqual(disk.list(keyFor("equity")), ["AAPL"]);
});

test("an unavailable localStorage getter does not throw or silently claim persistence", () => {
  const store = createStore("crypto", () => { throw new Error("SecurityError"); });
  assert.deepEqual(store.refresh(), { saved: [], notice: unavailable });
  assert.deepEqual(store.toggle("bitcoin"), { saved: ["bitcoin"], notice: unavailable });
  assert.deepEqual(store.toggle("ethereum").saved, ["bitcoin", "ethereum"]);
  assert.deepEqual(store.toggle("bitcoin").saved, ["ethereum"]);
});

test("malformed canonical or legacy data is never overwritten; recoverable string IDs remain visible", () => {
  for (const [canonical, old] of [['{"invalid":true}', '["bitcoin"]'], ['["ethereum",42,"outside-basket"]', null], ['["ethereum"]', '{broken']]) {
    const initial = { [key]: canonical, ...(old === null ? {} : { [legacy]: old }) };
    const disk = storage(initial), store = createStore("crypto", () => disk);
    assert.equal(store.refresh().notice, malformed);
    const before = new Map(disk.values);
    store.toggle("solana");
    assert.ok(store.getSnapshot().saved.includes("solana"));
    assert.equal(store.getSnapshot().notice, malformed);
    assert.deepEqual(disk.values, before);
    assert.equal(disk.getItem(marker), null);
    if (canonical.includes("outside-basket")) assert.ok(store.getSnapshot().saved.includes("outside-basket"));
  }
});

test("a new instance reads the latest canonical list before toggling and native-event refresh synchronizes tabs", () => {
  const disk = storage(), first = createStore("crypto", () => disk), second = createStore("crypto", () => disk);
  first.refresh(); second.refresh();
  first.toggle("bitcoin"); second.toggle("ethereum");
  assert.deepEqual(disk.list(key), ["bitcoin", "ethereum"], "stale local snapshots do not clobber another tab's star");
  assert.deepEqual(first.refresh().saved, ["bitcoin", "ethereum"]);
  second.toggle("bitcoin");
  assert.deepEqual(first.refresh().saved, ["ethereum"]);
  disk.values.delete(key);
  assert.deepEqual(first.refresh().saved, []);
});

test("equity stays isolated; healthy reads do not rewrite arrays or touch crypto migration", () => {
  const disk = storage({ [keyFor("equity")]: '["BRK.B","NVDA","NVDA"]', [legacy]: '{broken' });
  const store = createStore("equity", () => disk);
  assert.deepEqual(store.refresh(), { saved: ["BRK.B", "NVDA"], notice: null });
  assert.equal(disk.writes.length, 0);
  store.toggle("NVDA");
  assert.deepEqual(disk.list(keyFor("equity")), ["BRK.B"]);
  assert.equal(disk.getItem(marker), null);
  assert.equal(disk.getItem(legacy), '{broken');
  assert.equal(relevantKey("crypto", key), true);
  assert.equal(relevantKey("crypto", legacy), true);
  assert.equal(relevantKey("crypto", marker), true);
  assert.equal(relevantKey("equity", null), true, "clear events refresh either market");
  assert.equal(relevantKey("equity", legacy), false);
  assert.equal(relevantKey("crypto", "some-unrelated-preference"), false);
});

test("a browser that silently rejects writes cannot retire legacy data", () => {
  const disk = storage({ [legacy]: '["bitcoin"]' });
  disk.ignoreKey = key;
  const store = createStore("crypto", () => disk);
  assert.equal(store.refresh().notice, migration);
  assert.equal(disk.getItem(marker), null);
  assert.equal(disk.getItem(key), null);
});
