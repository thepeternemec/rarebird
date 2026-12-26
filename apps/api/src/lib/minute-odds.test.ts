import assert from "node:assert/strict";
import { afterEach, beforeEach, test } from "node:test";
import type { ObjectStore } from "./blob-memory.js";
import { minuteOddsEnabled, readMinuteOdds, runMinuteOdds } from "./minute-odds.js";
import type { CryptoQuote } from "./kalshi-crypto.js";

const mode = { landingOnly: false, minuteOdds: true, kalshi: true, polymarketPairs: true };
const enabled = { VERCEL_ENV: "production", RAREBIRD_PIPELINE_ENABLED: "true", RAREBIRD_LOW_USAGE: "true",
  RAREBIRD_POLYMARKET_PAIRS: "true", RAREBIRD_KALSHI_ENABLED: "true", RAREBIRD_CRYPTO_ODDS_ENABLED: "true" };
const prior = { ...process.env };
beforeEach(() => Object.assign(process.env, enabled));
afterEach(() => {
  for (const key of Object.keys(enabled)) {
    if (prior[key] === undefined) delete process.env[key];
    else process.env[key] = prior[key];
  }
});
const iso = (at: number) => new Date(at).toISOString();
const base = Date.parse("2026-12-26T14:00:02Z");
function quote(at: number): CryptoQuote {
  return { symbol: "ETH", observed_at: iso(at), open_time: iso(base - 2000), close_time: iso(base - 2000 + 900_000),
    valid_until: iso(at + 90_000), kalshi_ask: 52, kalshi_bid: 50, poly_ask: 47, poly_bid: 46,
    kalshi_href: "https://kalshi.com/markets/eth", poly_href: "https://polymarket.com/event/eth" };
}
class FakeBlob implements ObjectStore {
  row: { text: string; etag: string } | null = null;
  writes = 0;
  reads = 0;
  async read(key: string) {
    this.reads++;
    assert.equal(key, "rarebird/v1/crypto-odds.json");
    return this.row;
  }
  async write(key: string, text: string, expected: string | null, days: number) {
    assert.equal(key, "rarebird/v1/crypto-odds.json");
    assert.equal(days, 1);
    if ((this.row?.etag ?? null) !== expected) throw new Error("conflict");
    const etag = String(++this.writes);
    this.row = { text, etag };
    return etag;
  }
  async remove() { assert.fail("no cleanup loop"); }
}

test("all deployment and operator gates precede storage or provider work", async () => {
  const blob = new FakeBlob();
  assert.ok(minuteOddsEnabled(mode));
  for (const key of Object.keys(mode)) {
    const off = { ...mode, [key]: key === "landingOnly" };
    assert.deepEqual(await runMinuteOdds(off, blob, () => base, async () => assert.fail()), { status: "disabled" });
  }
  for (const [k,v] of Object.entries(enabled)) {
    process.env[k] = k === "VERCEL_ENV" ? "preview" : "false";
    assert.equal(minuteOddsEnabled(mode), false);
    process.env[k] = v;
  }
  assert.equal(blob.reads, 0);
});

test("concurrent cron deliveries reserve one minute, and the next minute publishes separately", async () => {
  const blob = new FakeBlob();
  let time = base, calls = 0;
  const run = () => runMinuteOdds(mode, blob, () => time, async () => { calls++; return [quote(time)]; });
  const result = await Promise.all([run(), run(), run()]);
  assert.equal(result.filter(r => r.status === "published").length, 1);
  assert.equal((await run()).status, "skipped");
  assert.equal(calls, 1);
  assert.equal(blob.writes, 2);
  assert.deepEqual(await readMinuteOdds(blob, () => time), { generated_at: iso(time), crypto: [quote(time)] });
  time += 60_000;
  assert.equal((await run()).status, "published");
  assert.equal(calls, 2);
  assert.equal((await readMinuteOdds(blob, () => time))?.generated_at, iso(time));
  assert.equal(blob.writes, 4);
});

test("an outage retains the original timestamps only until expiry, with no second attempt", async () => {
  const blob = new FakeBlob();
  await runMinuteOdds(mode, blob, () => base, async () => [quote(base)]);
  const time = base + 60_000;
  const failed = await runMinuteOdds(mode, blob, () => time, async () => {
    assert.equal((await readMinuteOdds(blob, () => time))?.generated_at, iso(base));
    return [];
  });
  assert.equal(failed.status, "unavailable");
  assert.equal((await runMinuteOdds(mode, blob, () => time, async () => assert.fail())).status, "skipped");
  assert.equal((await readMinuteOdds(blob, () => base + 89_999))?.generated_at, iso(base));
  assert.equal(await readMinuteOdds(blob, () => base + 90_000), null);
  assert.equal(await readMinuteOdds(blob, () => base - 1), null);
  const late = base + 880_000;
  await runMinuteOdds(mode, blob, () => late, async () => [quote(late)]);
  assert.equal(await readMinuteOdds(blob, () => base - 2000 + 900_000), null);
});

test("a delayed publisher cannot replace a newer minute even if its own clock is behind", async () => {
  const blob = new FakeBlob();
  const next = base + 60_000;
  const first = await runMinuteOdds(mode, blob, () => base, async () => {
    const second = await runMinuteOdds(mode, blob, () => next, async () => [quote(next)]);
    assert.equal(second.status, "published");
    return [quote(base)];
  });
  assert.equal(first.status, "superseded");
  assert.equal((await readMinuteOdds(blob, () => next))?.generated_at, iso(next));
});

test("an ambiguous reservation fails closed without starting another batch", async () => {
  const blob = new FakeBlob();
  const write = blob.write.bind(blob);
  blob.write = async (...args) => { await write(...args); throw new Error("lost acknowledgement"); };
  await assert.rejects(runMinuteOdds(mode, blob, () => base, async () => assert.fail()), /lost acknowledgement/);
  assert.equal((await runMinuteOdds(mode, blob, () => base, async () => assert.fail())).status, "skipped");
  assert.equal(await readMinuteOdds(blob, () => base), null);
});
