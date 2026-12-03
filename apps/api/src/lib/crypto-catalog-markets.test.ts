import assert from "node:assert/strict";
import { test } from "node:test";
import type { PricesPayload, Sourced } from "@rarebird/contracts";
import { createCryptoCatalogMarkets, type CryptoCatalogPrice } from "./crypto-catalog-markets.js";
import { UpstreamCache } from "./market-cache.js";

const START = Date.parse("2026-12-03T20:00:00Z");
const registry = (size: number): CryptoCatalogPrice[] => Array.from({ length: size }, (_, index) => ({
  beat_id: `beat-${index}`, label: `Catalog coin ${index}`, ticker: `T${index}`, coingecko_id: `coin-${String(index).padStart(3, "0")}`,
}));
function quote(id: string, overrides: Record<string, unknown> = {}) {
  return { id, name: "Provider name", symbol: "collision", current_price: 3, market_cap: 10, total_volume: 4,
    price_change_percentage_24h: -2, price_change_percentage_1h_in_currency: 1, price_change_percentage_7d_in_currency: 4,
    last_updated: new Date(START - 30_000).toISOString(), market_cap_rank: 4,
    image: "https://coin-images.coingecko.com/coins/images/1/large/icon.png", sparkline_in_7d: { price: [1, 2, 3] }, ...overrides };
}
function harness(entries = registry(1), load: (url: URL) => Promise<unknown> = async url => ids(url).map(id => quote(id)), fallback?: () => Promise<Sourced<PricesPayload>>) {
  let current = START;
  const requests: URL[] = [];
  let fallbackCalls = 0;
  const read = createCryptoCatalogMarkets({ registry: entries, now: () => current, cache: new UpstreamCache(() => current),
    getJson: async <T>(url: string) => { const parsed = new URL(url); requests.push(parsed); return await load(parsed) as T; },
    fallback: async () => { fallbackCalls++; if (fallback) return fallback(); throw new Error("no fallback"); },
  });
  return { read, requests, advance: (ms: number) => { current += ms; }, fallbackCalls: () => fallbackCalls };
}
const ids = (url: URL) => url.searchParams.get("ids")!.split(",");
const tick = () => new Promise<void>(resolve => setImmediate(resolve));
function basket(): Sourced<PricesPayload> {
  return { source: "coingecko", source_url: "https://www.coingecko.com", fetched_at: new Date(START - 10_000).toISOString(), ttl_seconds: 90,
    freshness: { status: "fresh", age_seconds: 10, refresh_in_seconds: 80 },
    data: { assets: [{ id: "coin-000", name: "Provider", symbol: "X", price_usd: 7, market_cap_usd: 80, volume_24h_usd: 4,
      change_24h: 0.1, observed_at: new Date(START - 60_000).toISOString() },
      { id: "not-catalog", name: "Outside", symbol: "T0", price_usd: 8, market_cap_usd: 90, volume_24h_usd: 4, observed_at: new Date(START).toISOString() }], unsupported: [] } };
}

test("all 468 mapped catalog assets, not just 50, use two deterministic bounded batches", async () => {
  const entries = [...registry(468).reverse(), { beat_id: "unmapped", label: "Unknown", ticker: "?", coingecko_id: null }];
  const h = harness(entries);
  const result = await h.read();
  assert.equal(result.data.coverage, "catalog");
  assert.equal(result.data.assets.length, 468);
  assert.equal(h.requests.length, 2);
  assert.deepEqual(h.requests.map(url => ids(url).length), [250, 218]);
  assert.deepEqual(h.requests.flatMap(ids), registry(468).map(entry => entry.coingecko_id));
  for (const url of h.requests) {
    assert.equal(url.searchParams.get("vs_currency"), "usd");
    assert.equal(url.searchParams.get("per_page"), "250");
    assert.equal(url.searchParams.get("page"), "1");
    assert.equal(url.searchParams.get("sparkline"), "true");
    assert.equal(url.searchParams.get("price_change_percentage"), "1h,24h,7d");
  }
  assert.deepEqual(result.data.catalog_coverage, { total: 469, mapped: 468, returned: 468, quoted: 468, unmapped: ["unmapped"], missing: [], unavailable: [] });
  const row = result.data.assets.find(row => row.id === "coin-000")!;
  assert.equal(row.beat_id, "beat-0");
  assert.equal(row.name, "Provider name");
  assert.equal(row.symbol, "COLLISION");
  assert.equal(row.observed_at, new Date(START - 30_000).toISOString());
  assert.equal(row.fetched_at, new Date(START).toISOString());
  assert.equal(row.change_24h, -0.02);
  assert.equal(row.change_1h, 0.01);
  assert.equal(row.change_7d, 0.04);
  assert.equal(row.rank, 4);
  assert.equal(row.icon_url, "https://coin-images.coingecko.com/coins/images/1/large/icon.png");
  assert.deepEqual(row.sparkline_7d, [1, 2, 3]);
  assert.equal(result.source, "coingecko");
  await h.read();
  assert.equal(h.requests.length, 2);
});

test("one failed batch preserves other quotes and distinguishes missing, unavailable and unmapped", async () => {
  const entries = [...registry(251), { beat_id: "unknown", label: "Unknown", ticker: "?", coingecko_id: null }];
  const h = harness(entries, async url => {
    if (ids(url).includes("coin-250")) throw new Error("429");
    return ids(url).slice(1).map(id => quote(id));
  });
  const result = await h.read();
  assert.equal(result.data.assets.length, 249);
  assert.deepEqual(result.data.catalog_coverage?.missing, ["beat-0"]);
  assert.deepEqual(result.data.catalog_coverage?.unavailable, ["beat-250"]);
  assert.deepEqual(result.data.catalog_coverage?.unmapped, ["unknown"]);
  assert.equal(h.fallbackCalls(), 0);
  await h.read();
  assert.equal(h.requests.length, 2, "failed cold batches also have a retry cooldown");
  h.advance(120_000);
  await h.read({ noStale: true });
  assert.equal(h.requests.length, 4);
});

test("identity, duplicate IDs, invalid values, future timestamps and nulls are handled without inference", async () => {
  const entries = registry(15);
  entries.push({ beat_id: "collision-a", label: "A", ticker: "T0", coingecko_id: "colliding" },
    { beat_id: "collision-b", label: "B", ticker: "T0", coingecko_id: "colliding" });
  const h = harness(entries, async () => [
    quote("unrequested", { symbol: "T0", name: "Catalog coin 0" }),
    quote("coin-000", { current_price: null, market_cap: null, total_volume: null, last_updated: null,
      price_change_percentage_24h: null, image: "https://evil.example/icon.png", market_cap_rank: -1, sparkline_in_7d: { price: [1, Infinity] } }),
    quote("coin-001", { current_price: NaN }), quote("coin-002", { market_cap: Infinity }),
    quote("coin-003", { total_volume: -1 }), quote("coin-004", { current_price: -1 }),
    quote("coin-005", { last_updated: new Date(START + 1).toISOString() }),
    quote("coin-006", { last_updated: "garbage" }), quote("coin-007", { current_price: "1" }),
    quote("coin-008", { price_change_percentage_24h: Infinity }), quote("coin-009"), quote("coin-009"),
    quote("coin-010", { name: "" }), quote("coin-011", { symbol: null }),
    quote("coin-012", { market_cap: -1 }), quote("coin-013", { total_volume: NaN }),
    quote("coin-014", { current_price: 0, market_cap: 0, total_volume: 0 }), quote("colliding"),
  ]);
  const result = await h.read();
  assert.deepEqual(result.data.assets.map(row => row.id), ["coin-014", "coin-000"]);
  const row = result.data.assets.find(row => row.id === "coin-000")!;
  assert.equal(row.price_usd, null);
  assert.equal(row.market_cap_usd, null);
  assert.equal(row.volume_24h_usd, null);
  assert.equal(row.observed_at, null);
  assert.equal(row.change_24h, null);
  assert.equal(row.icon_url, null);
  assert.equal(row.rank, null);
  assert.deepEqual(row.sparkline_7d, []);
  assert.equal(result.data.assets[0]?.price_usd, 0, "a measured zero is not a fabricated placeholder");
  assert.equal(result.data.catalog_coverage?.quoted, 1);
  assert.equal(result.data.catalog_coverage?.missing.length, 13);
  assert.deepEqual(result.data.catalog_coverage?.unmapped, ["collision-a", "collision-b"]);
  assert.equal(ids(h.requests[0]!).includes("colliding"), false);
});

test("all failed batches use exact-mapped basket fallback and preserve explicit catalog unavailability", async () => {
  const h = harness(registry(251), async () => { throw new Error("down"); }, async () => basket());
  const result = await h.read();
  assert.equal(result.data.coverage, "tracked_basket");
  assert.equal(result.data.assets.length, 1);
  assert.equal(result.data.assets[0]?.beat_id, "beat-0");
  assert.equal(result.data.assets[0]?.observed_at, new Date(START - 60_000).toISOString());
  assert.equal(result.data.assets[0]?.fetched_at, basket().fetched_at);
  assert.equal(result.data.assets[0]?.rank, null);
  assert.equal(result.data.catalog_coverage?.unavailable.length, 251);
  assert.equal(result.data.catalog_coverage?.missing.length, 0);
  await h.read();
  assert.equal(h.requests.length, 2);
  assert.equal(h.fallbackCalls(), 1);
});

test("a cached fallback never renews the source timestamp or satisfies noStale after its own TTL", async () => {
  const h = harness(registry(1), async () => { throw new Error("down"); }, async () => basket());
  const first = await h.read();
  assert.equal(first.ttl_seconds, 90);
  h.advance(80_001);
  const stale = await h.read();
  assert.equal(stale.freshness.status, "stale");
  assert.equal(stale.fetched_at, first.fetched_at);
  await assert.rejects(h.read({ noStale: true }), /no fresh snapshot/);
  assert.equal(h.requests.length, 1);
  assert.equal(h.fallbackCalls(), 1);
});

test("fully unavailable cold reads, including fallback failures, do not refresh flood", async () => {
  const h = harness(registry(251), async () => { throw new Error("down"); });
  await assert.rejects(h.read(), /no fallback/);
  await assert.rejects(h.read({ noStale: true }), /no fallback/);
  assert.equal(h.requests.length, 2);
  assert.equal(h.fallbackCalls(), 1);
  h.advance(120_000);
  await assert.rejects(h.read({ noStale: true }), /no fallback/);
  assert.equal(h.requests.length, 4);
  assert.equal(h.fallbackCalls(), 2);
});

test("successful empty results are missing quotes, not an unavailable batch or a reason to use basket", async () => {
  const h = harness(registry(1), async () => []);
  const result = await h.read();
  assert.equal(result.data.coverage, "catalog");
  assert.deepEqual(result.data.assets, []);
  assert.deepEqual(result.data.catalog_coverage?.missing, ["beat-0"]);
  assert.deepEqual(result.data.catalog_coverage?.unavailable, []);
  assert.equal(h.fallbackCalls(), 0);
});

test("stale reads keep original fetched and observed times, noStale refuses old quotes and failures back off", async () => {
  let failed = false;
  const h = harness(registry(1), async url => {
    if (failed) throw new Error("down");
    return ids(url).map(id => quote(id));
  });
  const first = await h.read();
  h.advance(120_001);
  failed = true;
  const stale = await h.read();
  assert.equal(stale.freshness.status, "stale");
  assert.equal(stale.fetched_at, first.fetched_at);
  assert.equal(stale.data.assets[0]?.observed_at, first.data.assets[0]?.observed_at);
  await tick();
  assert.equal(h.requests.length, 2);
  await h.read();
  assert.equal(h.requests.length, 2);
  await assert.rejects(h.read({ noStale: true }), /no fallback/);
  assert.equal(h.requests.length, 2, "noStale does not bypass failed batch cooldown");
  h.advance(120_000);
  failed = false;
  const recovered = await h.read({ noStale: true });
  assert.equal(recovered.freshness.status, "fresh");
  assert.notEqual(recovered.fetched_at, first.fetched_at);
  assert.equal(recovered.data.assets[0]?.observed_at, first.data.assets[0]?.observed_at, "source observation is never restamped");
});

test("concurrent cold reads deduplicate each batch and actual provider concurrency never exceeds two", async () => {
  let active = 0;
  let maximum = 0;
  const h = harness(registry(501), async url => {
    active++;
    maximum = Math.max(maximum, active);
    await tick();
    active--;
    return ids(url).map(id => quote(id));
  });
  const results = await Promise.all(Array.from({ length: 20 }, () => h.read()));
  assert.equal(h.requests.length, 3);
  assert.equal(maximum, 2);
  assert.ok(results.every(result => result.data.assets.length === 501));
});

test("malformed batch responses are unavailable and never cached as valid catalog quotes", async () => {
  const h = harness(registry(251), async url => ids(url).includes("coin-250") ? { error: "bad" } : ids(url).map(id => quote(id)));
  const result = await h.read();
  assert.equal(result.data.assets.length, 250);
  assert.deepEqual(result.data.catalog_coverage?.unavailable, ["beat-250"]);
});
