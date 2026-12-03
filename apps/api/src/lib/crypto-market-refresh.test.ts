import assert from "node:assert/strict";
import { test } from "node:test";
import { currentCryptoMarkets, type cryptoMarkets } from "./market.js";
import type { CacheReadOptions } from "./market-cache.js";
const at = "2026-12-03T20:00:00Z";
const snapshot = (status: "fresh" | "stale"): Awaited<ReturnType<typeof cryptoMarkets>> => ({ source: "coingecko", source_url: "https://www.coingecko.com", fetched_at: at, ttl_seconds: 120,
  freshness: { status, age_seconds: status === "fresh" ? 0 : 121, refresh_in_seconds: status === "fresh" ? 120 : 0 }, data: { coverage: "catalog", assets: [] } });

test("HTTP markets await a stale-while-revalidate fill and preserve the provider's fresh clock", async () => {
  const calls: Array<CacheReadOptions | undefined> = [], stale = snapshot("stale"), fresh = snapshot("fresh");
  const result = await currentCryptoMarkets(async options => { calls.push(options); return options?.noStale ? fresh : stale; });
  assert.deepEqual(calls, [undefined, { noStale: true }]); assert.equal(result, fresh); assert.equal(result.fetched_at, at);
});

test("staggered batch expiry gets one bounded second strict pass, never a refresh loop", async () => {
  let reads = 0; const stale = snapshot("stale"), fresh = snapshot("fresh");
  assert.equal(await currentCryptoMarkets(async () => ++reads < 3 ? stale : fresh), fresh); assert.equal(reads, 3);
  reads = 0; assert.equal(await currentCryptoMarkets(async () => { reads++; return stale; }), stale); assert.equal(reads, 3);
});

test("healthy HTTP market reads never force a second fetch and failed refreshes keep explicitly stale data", async () => {
  let reads = 0; const fresh = snapshot("fresh");
  assert.equal(await currentCryptoMarkets(async () => { reads++; return fresh; }), fresh); assert.equal(reads, 1);
  const stale = snapshot("stale");
  assert.equal(await currentCryptoMarkets(async options => { if (options?.noStale) throw Error("provider offline"); return stale; }), stale);
  assert.equal(stale.freshness.status, "stale");
  await assert.rejects(currentCryptoMarkets(async () => { throw Error("no cached data"); }), /no cached data/);
});
