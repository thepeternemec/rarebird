import assert from "node:assert/strict";
import { test } from "node:test";
import { SEED_BEATS } from "./seed.js";
import { CRYPTO_CATALOG_PRICES, CRYPTO_PRICE_IDENTITY_SOURCE, cryptoCatalogBeatId, cryptoCatalogPriceId } from "./crypto-catalog-prices.js";

test("every crypto catalog identity has a pinned provider mapping or explicit unresolved status", () => {
  const crypto = SEED_BEATS.filter(row => row.asset === "crypto");
  assert.equal(crypto.length, 502);
  assert.deepEqual(CRYPTO_CATALOG_PRICES.map(row => row.beat_id).sort(), crypto.map(row => row.beat_id).sort());
  const providerIds: string[] = [];
  for (const row of CRYPTO_CATALOG_PRICES) {
    const asset = crypto.find(asset => asset.beat_id === row.beat_id)!;
    assert.equal(row.ticker, asset.ticker); assert.equal(row.label, asset.label);
    if (row.coingecko_id !== null) {
      assert.match(row.coingecko_id, /^[a-z0-9][a-z0-9-]{0,99}$/);
      assert.equal(row.match, "unique_name_symbol");
      assert.equal(cryptoCatalogPriceId(row.beat_id), row.coingecko_id);
      assert.equal(cryptoCatalogBeatId(row.coingecko_id), row.beat_id);
      providerIds.push(row.coingecko_id);
    } else { assert.ok(["ambiguous", "missing"].includes(row.match)); assert.equal(cryptoCatalogPriceId(row.beat_id), null); }
  }
  assert.equal(providerIds.length, 468); assert.equal(new Set(providerIds).size, providerIds.length);
  assert.equal(CRYPTO_CATALOG_PRICES.filter(row => row.match === "ambiguous").length, 24);
  assert.equal(CRYPTO_CATALOG_PRICES.filter(row => row.match === "missing").length, 10);
  assert.equal(CRYPTO_PRICE_IDENTITY_SOURCE.source_url, "https://api.coingecko.com/api/v3/coins/list?include_platform=false");
  assert.match(CRYPTO_PRICE_IDENTITY_SOURCE.source_sha256, /^[a-f0-9]{64}$/);
});

test("cross-market symbols never link equities to provider coins, and unresolved tokens stay unlinked", () => {
  const collisions = SEED_BEATS.filter(row => row.asset === "crypto" && SEED_BEATS.some(other => other.asset !== "crypto" && other.ticker === row.ticker));
  assert.equal(collisions.length, 14);
  for (const crypto of collisions) for (const other of SEED_BEATS.filter(row => row.asset !== "crypto" && row.ticker === crypto.ticker)) {
    assert.equal(cryptoCatalogPriceId(other.beat_id), null);
  }
  assert.equal(cryptoCatalogPriceId("b_not_a_catalog_asset"), null);
  assert.equal(cryptoCatalogBeatId("not-a-provider-id-in-the-registry"), null);
  for (const ticker of ["DASH", "BEAM", "STABLE", "AUSDT"]) {
    const row = CRYPTO_CATALOG_PRICES.find(row => row.ticker === ticker)!;
    assert.equal(row.coingecko_id, null, `${ticker} must not select a same-symbol token without identity evidence`);
  }
});
