import assert from "node:assert/strict";
import { afterEach, beforeEach, test } from "node:test";
import type { ObjectStore } from "./blob-memory.js";
import { readStreamWindow, streamEnabled, minuteOddsEnabled, readMinuteOdds, runMinuteOdds } from "./minute-odds.js";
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
  const run = () => runMinuteOdds(mode, blob, () => time, async () => { calls++; return { crypto: [quote(time)] }; });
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
  await runMinuteOdds(mode, blob, () => base, async () => ({ crypto: [quote(base)] }));
  const time = base + 60_000;
  const failed = await runMinuteOdds(mode, blob, () => time, async () => {
    assert.equal((await readMinuteOdds(blob, () => time))?.generated_at, iso(base));
    return { crypto: [] };
  });
  assert.equal(failed.status, "unavailable");
  assert.equal((await runMinuteOdds(mode, blob, () => time, async () => assert.fail())).status, "skipped");
  assert.equal((await readMinuteOdds(blob, () => base + 89_999))?.generated_at, iso(base));
  assert.equal(await readMinuteOdds(blob, () => base + 90_000), null);
  assert.equal(await readMinuteOdds(blob, () => base - 1), null);
  const late = base + 880_000;
  await runMinuteOdds(mode, blob, () => late, async () => ({ crypto: [quote(late)] }));
  assert.equal(await readMinuteOdds(blob, () => base - 2000 + 900_000), null);
});

test("a delayed publisher cannot replace a newer minute even if its own clock is behind", async () => {
  const blob = new FakeBlob();
  const next = base + 60_000;
  const first = await runMinuteOdds(mode, blob, () => base, async () => {
    const second = await runMinuteOdds(mode, blob, () => next, async () => ({ crypto: [quote(next)] }));
    assert.equal(second.status, "published");
    return { crypto: [quote(base)] };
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

test("validated contract IDs survive a missed minute and never leak into public reads", async () => {
  const blob = new FakeBlob();
  const catalog = { start: base - 2000, contracts: [{ symbol: "ETH" as const, condition: "0x" + "1".repeat(64), token: "123" }] };
  await runMinuteOdds(mode, blob, () => base, async () => ({ crypto: [quote(base)], catalog }));
  assert.deepEqual(Object.keys((await readMinuteOdds(blob, () => base))!), ["generated_at", "crypto"]);
  for (const delay of [60_000, 120_000]) {
    await runMinuteOdds(mode, blob, () => base + delay, async (_, prior) => {
      assert.deepEqual(prior, catalog);
      return { crypto: [] };
    });
  }
});

test("stream admission uses only verified current contracts from an authorized minute", async () => {
  const blob = new FakeBlob();
  const live = { ...mode, liveOdds: true };
  const secret = process.env.CRON_SECRET;
  const cut = process.env.RAREBIRD_CRYPTO_STREAM_ENABLED;
  try {
    delete process.env.CRON_SECRET;
    assert.equal(streamEnabled(live), false);
    process.env.CRON_SECRET = "test";
    process.env.RAREBIRD_CRYPTO_STREAM_ENABLED = "false";
    assert.equal(streamEnabled(live), false);
    delete process.env.RAREBIRD_CRYPTO_STREAM_ENABLED;
    assert.equal(streamEnabled(mode), false);
    assert.equal(streamEnabled(live), true);
    const contract = { symbol: "ETH" as const, condition: "0x" + "1".repeat(64), token: "123" };
    const catalog = { start: base - 2000, contracts: [contract,
      { symbol: "BTC" as const, condition: "0x" + "2".repeat(64), token: "456" }] };
    const result = (at: number) => ({ catalog, crypto: [{ ...quote(at),
      kalshi_href: "https://kalshi.com/markets/kxeth15m/ethereum-price-up-down/kxeth15m-26dec260915?op_market_ticker=KXETH15M-26DEC260915-15",
      poly_href: "https://polymarket.com/event/eth-updown-15m-" + catalog.start / 1000 }] });
    await runMinuteOdds(mode, blob, () => base, async () => result(base));
    assert.equal(await readStreamWindow(blob, () => base), null);
    const time = base + 60000;
    await runMinuteOdds(live, blob, () => time, async () => result(time));
    assert.deepEqual(await readStreamWindow(blob, () => time), { start: catalog.start,
      targets: [{ ...contract, ticker: "KXETH15M-26DEC260915-15" }] });
    assert.equal(await readStreamWindow(blob, () => time + 90000), null);
    assert.equal(await readStreamWindow(blob, () => catalog.start + 900000), null);
  } finally {
    if (secret === undefined) delete process.env.CRON_SECRET; else process.env.CRON_SECRET = secret;
    if (cut === undefined) delete process.env.RAREBIRD_CRYPTO_STREAM_ENABLED; else process.env.RAREBIRD_CRYPTO_STREAM_ENABLED = cut;
  }
});
