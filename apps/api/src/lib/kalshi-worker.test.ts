import assert from "node:assert/strict";
import { test } from "node:test";
import { MemoryRepository, type ObjectStore } from "./blob-memory.js";
import { KALSHI_MAX_BYTES, type KalshiSnapshot } from "./kalshi.js";
import { emptyMemory, fitMemory, iso, MAX_SNAPSHOT_BYTES, REFRESH_MS, type Memory } from "./memory.js";
import { refreshMemory } from "./refresh.js";

class FixtureStore implements ObjectStore {
  rows = new Map<string, { text: string; etag: string }>();
  writes = 0;
  async read(path: string) { return this.rows.get(path) ?? null; }
  async write(path: string, text: string, expected: string | null) {
    if ((this.rows.get(path)?.etag ?? null) !== expected) throw new Error("conflict");
    const etag = String(++this.writes);
    this.rows.set(path, { text, etag });
    return etag;
  }
  async remove(path: string) { this.rows.delete(path); }
}

const start = Date.parse("2026-12-20T12:00:00Z");
const config = { scoring: false, questionCap: 1, callCap: 1, lowUsage: true, kalshi: true };
const collect = async () => ({ reports: [], quotes: [], notes: ["Fixture provider"], news_sources: 1 });
const valid_until = iso(start + REFRESH_MS + 120_000);
const sample: KalshiSnapshot = {
  status: "partial", generated_at: iso(start), valid_until, markets: [{
    ticker: "KXBTCD-26DEC2017-T90000", event_ticker: "KXBTCD-26DEC2017", title: "Bitcoin above $90,000?",
    yes_sub_title: "Above $90,000", rules_primary: "The test index must exceed $90,000 at 17:00 ET.", rules_secondary: "",
    close_time: iso(start + 36_000_000), observed_at: iso(start), valid_until,
    href: "https://kalshi.com/markets/kxbtcd/bitcoin-price/kxbtcd-26dec2017?op_market_ticker=KXBTCD-26DEC2017-T90000", yes_ask: 52, yes_bid: 49,
  }],
};

test("A single leased batch publishes Kalshi without scoring, extra writes or collection on reads", async () => {
  let now = start, requests = 0;
  const store = new FixtureStore(), repo = new MemoryRepository(store, () => now);
  const result = await refreshMemory(repo, config, { collect, collectKalshi: async clock => {
    requests++;
    assert.equal(clock(), now);
    return sample;
  } });
  assert.deepEqual(result.kalshi, { status: "partial", markets: 1 });
  assert.equal(result.questions, 0);
  assert.equal(result.model_calls, 0);
  assert.equal((await repo.control()).value.attempts.length, 0);
  const baseline = new FixtureStore();
  await refreshMemory(new MemoryRepository(baseline, () => now), { ...config, kalshi: false }, { collect });
  assert.deepEqual((await repo.read()).kalshi, sample);
  const expiredReader = new MemoryRepository(store, () => Date.parse(valid_until));
  assert.equal((await expiredReader.read()).kalshi, undefined);
  assert.equal(store.writes, baseline.writes);
  assert.equal(requests, 1);
  now = start + REFRESH_MS;
  await refreshMemory(repo, config, { collect, collectKalshi: async () => { throw new Error("offline"); } });
  assert.equal((await repo.read()).kalshi, undefined);
});

test("The optional Kalshi book is dropped before existing evidence when publication would overflow", () => {
  const memory = emptyMemory();
  memory.traces.push({ at: iso(start), input: { state: {} }, output: {} } as unknown as Memory["traces"][number]);
  memory.coverage.notes = [""];
  memory.coverage.notes[0] = "x".repeat(MAX_SNAPSHOT_BYTES - Buffer.byteLength(JSON.stringify(memory)));
  const result = fitMemory({ ...memory, kalshi: sample }, start);
  assert.equal(result.kalshi, undefined);
  assert.equal(result.traces.length, 1);
  assert.equal(Buffer.byteLength(JSON.stringify(result)), MAX_SNAPSHOT_BYTES);
});

test("Kalshi needs explicit low-usage collection and room in the existing worker budget", async () => {
  let now = start, requests = 0;
  const repo = new MemoryRepository(new FixtureStore(), () => now);
  const collectKalshi = async () => { requests++; throw new Error("unexpected request"); };
  for (const flags of [{ kalshi: false }, { lowUsage: false }]) {
    const result = await refreshMemory(repo, { ...config, ...flags }, { collect, collectKalshi });
    assert.equal(result.kalshi?.status, "disabled");
    now += REFRESH_MS;
  }
  const delayed = await refreshMemory(repo, config, {
    collect: async () => { now += 141_000; return collect(); }, collectKalshi,
  });
  assert.equal(delayed.kalshi?.reason, "time_budget");
  now += REFRESH_MS;
  const full = await refreshMemory(repo, config, {
    collect: async () => ({ ...await collect(), notes: ["x".repeat(MAX_SNAPSHOT_BYTES - KALSHI_MAX_BYTES)] }), collectKalshi,
  });
  assert.equal(full.kalshi?.reason, "snapshot_space");
  assert.equal(requests, 0);
});

test("A failed, invalid or oversized Kalshi batch never blocks evidence or retries in the same interval", async () => {
  for (const invalid of [null, {}, { payload: "x".repeat(KALSHI_MAX_BYTES) }]) {
    const store = new FixtureStore(), clock = () => start;
    let requests = 0;
    const deps = { collect, collectKalshi: async () => {
      requests++;
      if (!invalid) throw new Error("timeout");
      return invalid as KalshiSnapshot;
    } };
    const repo = new MemoryRepository(store, clock);
    const result = await refreshMemory(repo, config, deps);
    assert.equal(result.status, "published");
    assert.equal(result.kalshi?.status, "failed");
    assert.equal(result.model_calls, 0);
    const memory = await repo.read();
    assert.equal(memory.kalshi, undefined);
    assert.deepEqual(memory.coverage.notes, ["Fixture provider"]);
    assert.equal((await refreshMemory(new MemoryRepository(store, clock), config, deps)).status, "skipped");
    assert.equal(requests, 1);
  }
});
