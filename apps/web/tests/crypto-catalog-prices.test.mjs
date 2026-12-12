import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import ts from "typescript";

function load(path, dependencies = {}) {
  const module = { exports: {} };
  const source = readFileSync(new URL(path, import.meta.url), "utf8");
  const { outputText } = ts.transpileModule(source, { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022, jsx: ts.JsxEmit.ReactJSX } });
  new Function("exports", "require", outputText)(module.exports, name => dependencies[name] ?? {});
  return module.exports;
}
const registry = load("../../../packages/contracts/src/crypto-catalog-prices.ts");
const identity = load("../components/site/landing-lookup-data.ts", { "@rarebird/contracts": registry });
const { cryptoQuoteState, cryptoCoverageLabel } = load("../components/site/crypto-market-board.tsx");
const now = Date.parse("2026-12-03T20:00:00Z");
const snapshot = { fetched_at: new Date(now).toISOString(), ttl_seconds: 120, freshness: { status: "fresh" }, data: { coverage: "catalog", assets: [] } };
const coin = { id: "bitcoin", symbol: "BTC", name: "Provider renamed Bitcoin", price_usd: 123, observed_at: new Date(now).toISOString() };

test("exact registry IDs survive name and symbol drift but reject lookalikes", () => {
  const bitcoin = identity.cryptoCatalogAssetForCoinId("bitcoin");
  assert.equal(bitcoin.beat_id, "b_06c91290de1c");
  assert.equal(identity.matchesCatalogCoin(bitcoin, { ...coin, symbol: "NEW" }), true);
  assert.equal(identity.matchesCatalogCoin(bitcoin, { ...coin, name: "Bitcoin", id: "another-bitcoin" }), false);
  assert.equal(identity.matchesCatalogCoin({ ...bitcoin, asset: "equity" }, coin), false);
  assert.equal(identity.cryptoCatalogAssetForCoinId("another-bitcoin"), undefined);
});

test("ambiguous and missing catalog identities remain unmapped", () => {
  const unresolved = registry.CRYPTO_CATALOG_PRICES.filter(row => row.coingecko_id === null);
  assert.ok(unresolved.length > 0);
  for (const row of unresolved) {
    assert.equal(identity.cryptoCatalogProviderId(row.beat_id), undefined);
    assert.equal(identity.matchesCatalogCoin({ ...row, asset: "crypto" }, { id: row.label.toLowerCase(), symbol: row.ticker, name: row.label }), false);
  }
});

test("mapped catalog identities beyond the former first fifty resolve directly", () => {
  const row = registry.CRYPTO_CATALOG_PRICES.slice(50).find(row => row.coingecko_id);
  assert.ok(row);
  assert.equal(identity.cryptoCatalogAssetForCoinId(row.coingecko_id)?.beat_id, row.beat_id);
  assert.equal(identity.matchesCatalogCoin({ ...row, asset: "crypto" }, { id: row.coingecko_id, symbol: "changed", name: "Changed name" }), true);
});

test("reverse resolution refuses duplicate provider identities", () => {
  const duplicate = load("../components/site/landing-lookup-data.ts", { "@rarebird/contracts": { CRYPTO_CATALOG_PRICES: [{ beat_id: "one", coingecko_id: "shared" }, { beat_id: "two", coingecko_id: "shared" }] } });
  assert.equal(duplicate.cryptoCatalogAssetForCoinId("shared"), undefined);
});

test("crypto quote freshness preserves retained stale prices and rejects unusable observations", () => {
  assert.equal(cryptoQuoteState(coin, snapshot, now), "fresh");
  assert.equal(cryptoQuoteState(coin, snapshot, now, true), "stale");
  assert.equal(cryptoQuoteState({ ...coin, observed_at: new Date(now - 720001).toISOString() }, snapshot, now), "stale");
  assert.equal(cryptoQuoteState(coin, { ...snapshot, freshness: { status: "stale" } }, now), "stale");
  assert.equal(cryptoQuoteState({ ...coin, fetched_at: new Date(now - 120001).toISOString() }, snapshot, now), "stale");
  for (const patch of [{ observed_at: null }, { observed_at: "bad" }, { observed_at: new Date(now + 60001).toISOString() }, { price_usd: null }, { price_usd: NaN }, { price_usd: Infinity }]) {
    assert.equal(cryptoQuoteState({ ...coin, ...patch }, snapshot, now), "unavailable");
  }
  assert.equal(cryptoQuoteState(undefined, snapshot, now), "unavailable");
});

test("coverage distinguishes quoted from mapped, missing and unresolved without claiming full pricing", () => {
  assert.equal(cryptoCoverageLabel({ ...snapshot, data: { ...snapshot.data, catalog_coverage: { total: 502, mapped: 468, returned: 466, quoted: 460, unmapped: Array(34).fill("beat"), missing: ["one"], unavailable: ["two"] } } }), "460 of 502 catalog assets priced · 468 mapped · 466 returned · 34 unmapped · 1 missing · 1 unavailable");
  assert.equal(cryptoCoverageLabel({ ...snapshot, data: { coverage: "tracked_basket", assets: [coin] } }), "Rankings unavailable · 1 tracked coins");
});
