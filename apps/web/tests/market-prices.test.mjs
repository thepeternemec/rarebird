import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import test from "node:test";
import ts from "typescript";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import * as contracts from "@rarebird/contracts";

const require = createRequire(import.meta.url);
function load(path, overrides = {}) {
  const source = readFileSync(new URL(path, new URL("../", import.meta.url)), "utf8");
  const { outputText } = ts.transpileModule(source, { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022, jsx: ts.JsxEmit.ReactJSX } });
  const module = { exports: {} };
  new Function("module", "exports", "require", outputText)(module, module.exports, name => {
    if (name in overrides) return overrides[name];
    if (name === "@rarebird/contracts") return contracts;
    if (name.endsWith(".css")) return {};
    if (name.startsWith("@/lib/")) return load("lib/" + name.slice(6) + ".ts", overrides);
    if (name === "./landing-lookup-data") return load("components/site/landing-lookup-data.ts", overrides);
    if (name === "./related-hyperliquid-contracts" || name === "./perp-strip" || name === "./crypto-mark" || name === "./asset-mark" || name === "./movement-board")
      return load("components/site/" + name.slice(2) + ".tsx", overrides);
    if (name === "./crypto-market-board") return load("components/site/crypto-market-board.tsx", overrides);
    if (name.startsWith("./")) return load("lib/" + name.slice(2) + ".ts", overrides);
    return require(name);
  });
  return module.exports;
}
const prices = load("components/site/signal-prices.tsx", { "./content": { API_BASE: "/api" } });
const observed = "2026-11-27T17:59:00Z";
const price = { symbol: "NVDA", price: 110, kind: "trade", observed_at: observed, change_percent: 10 };
const data = { source: "alpaca", feed: "iex", coverage: "IEX exchange only", fetched_at: "2026-11-29T12:00:00Z", prices: { b_bb964843350e: price }, quotes: {} };

test("stock price detail retains last trade and its date after hours and during a failed refresh", () => {
  const asset = { ...contracts.SEED_BEATS.find(asset => asset.ticker === "NVDA"), asset: "equity" };
  const html = renderToStaticMarkup(createElement(prices.SignalPrice, { asset, prices: { stocks: { data, failed: true }, now: Date.parse("2026-11-29T12:00:00Z") } }));
  for (const text of ["$110", "+10%", "vs prior close", "Last trade", observed, "Refresh unavailable", "IEX"]) assert.ok(html.includes(text), text);
  assert.ok(!html.includes("Market closed"));
  assert.ok(!/Kumo|forecast record|Forecast coverage|Kumo prediction/.test(html));
  assert.equal(prices.stockPriceFor({ ...data, prices: undefined, quotes: { id: { symbol: "AAPL", midpoint: 200, observed_at: observed } } }, "id").kind, "midpoint");
});

function renderDesk(market = "equity", failed = false, extra = {}) {
  const empty = () => null;
  const universe = contracts.STOCK_SCREENER_UNIVERSE.filter(stock => stock.symbol === "NVDA");
  const screen = { feed: { status: "market_closed", message: "Market closed", universe, coverage: [], recent: [], active: [], source: { feed: "iex", last_scan_at: observed }, coverage_counts: { screened: 0, warming_up: 0, held: 1 }, delivery: { configured: false } }, now: Date.parse("2026-11-29T12:00:00Z"), stale: false, error: false, loading: false, refresh() {} };
  const crypto = { snapshot: { source: "CoinGecko", fetched_at: observed, freshness: { status: "fresh" }, data: { coverage: "tracked_basket", assets: [{ id: "bitcoin", name: "Bitcoin", symbol: "btc", price_usd: 95000, change_24h: -0.02, observed_at: observed }] } }, now: Date.parse(observed), failed: false, loading: false };
  if (extra.coinHistory) crypto.snapshot.data.assets[0].sparkline_7d = extra.coinHistory;
  const Desk = load("components/site/market-terminal.tsx", {
    "next/navigation": { useRouter: () => ({ push() {} }) },
    "next/link": { default: ({ href, scroll, prefetch, children, ...rest }) => createElement("a", { href, ...rest }, children) },
    "./catalog-search": { default: empty },
    "./landing-lookup-data": load("components/site/landing-lookup-data.ts"),
    "./trader-evidence-panel": { default: empty, traderTime: value => value ?? "Not recorded" }, "./market-workspace": { AssetWorkspace: empty, CoinWorkspace: empty },
    "./crypto-market-board": { ...load("components/site/crypto-market-board.tsx", { "./content": { API_BASE: "/api" } }), useCryptoMarkets: () => crypto },
    "./share-discovery": { default: empty }, "./market-spotlight": { MarketSpotlightPanel: empty },
    "./prediction-engine": { default: empty },
    "./use-attention-feed": { useAttentionFeed: () => ({ data: { ranking: [] }, now: screen.now }) },
    "./signal-prices": { ...prices, useSignalPrices: () => ({ stocks: { data, failed }, refresh() {} }) },
  }).default;
  return renderToStaticMarkup(createElement(Desk, { ...extra, selection: { market, asset: market === "equity" ? { ...contracts.SEED_BEATS.find(row => row.ticker === "NVDA"), asset: "equity" } : undefined, coinId: market === "crypto" ? "bitcoin" : undefined } }));
}

test("stock desk shows real prices with an inactive detector and removes the market-closed notice", () => {
  const html = renderDesk();
  for (const text of ["$110", "+10.00%", "Last trade", "vs prior close", observed, "No current finding"]) assert.ok(html.includes(text), text);
  assert.ok(!html.includes("Market closed"));
  assert.ok(!/Kumo|forecast record|Forecast coverage|Kumo prediction/.test(html));
  assert.match(html, /data-direction="up"/);
  assert.ok(renderDesk("equity", true).includes("Refresh unavailable"));
});

test("crypto desk retains coin prices, daily changes and crypto links", () => {
  const html = renderDesk("crypto");
  for (const text of ["$95,000", "-2.00%", "Market cap", "/app/crypto?coin=bitcoin"]) assert.ok(html.includes(text), text);
  assert.match(html, /data-direction="down"/);
  assert.ok(!/Hourly forecast|Forecast coverage|Kumo/.test(html));
});

test("the selected Bitcoin workspace only opens unexpired HIP-4 contracts for its exact asset", () => {
  const beat = contracts.SEED_BEATS.find(row => row.ticker === "BTC" && row.asset === "crypto").beat_id;
  const snapshotTime = Date.parse(observed), expiry = new Date(snapshotTime + 600000).toISOString();
  const contract = { id: "hyperliquid:55:0", question: "BTC rule", ticker: "BTC", beat_id: beat, expiry, valid_until: expiry,
    side_label: "Yes", quote: { spread_cents: 2, midpoint_cents: 45 } };
  const hyperliquid = { status: "ready", generated_at: observed, valid_until: expiry, perps: [],
    contracts: [contract, { ...contract, id: "hyperliquid:56:0", beat_id: "other", question: "Wrong ID" }] };
  const html = renderDesk("crypto", false, { snapshotTime, hyperliquid });
  assert.match(html, /BTC rule/);
  assert.match(html, /45¢ midpoint · 2¢ spread/);
  assert.match(html, /contract=hyperliquid%3A55%3A0&amp;side=0#hyperliquid-contract/);
  assert.doesNotMatch(html, /Wrong ID/);
  assert.doesNotMatch(renderDesk("crypto", false, { snapshotTime: Date.parse(expiry), hyperliquid }), /BTC rule/);
});

test("asset desk charts provider history and never invents samples for a single price", () => {
  const ordinary = renderDesk("crypto");
  assert.doesNotMatch(ordinary, /class="tw-price-history"/);
  assert.match(ordinary, /aria-label="Bitcoin price comparison"/);
  const withSeries = renderDesk("crypto", false, { coinHistory: [98, 103, 99, 110] });
  assert.match(withSeries, /aria-label="Bitcoin recorded seven-day prices"/);
  assert.equal(withSeries.match(/<polyline points="([^"]+)"/)[1].split(" ").length, 4);
  assert.doesNotMatch(withSeries, /Hyperliquid mark/);
});

test("stock and crypto detail preserves measurements behind a price disclosure", () => {
  for (const html of [renderDesk("equity"), renderDesk("crypto")]) {
    assert.match(html, /class="tw-main-price"/);
    assert.match(html, /class="tw-market-stats"/);
    assert.match(html, /<details class="mv-quote">/);
    assert.match(html, /href="#market-attention"/);
  }
});

test("perp price history requires the exact asset, unexpired marks and ordered observations", () => {
  const beat = contracts.SEED_BEATS.find(row => row.ticker === "BTC" && row.asset === "crypto").beat_id;
  const snapshotTime = Date.parse(observed), expiry = new Date(snapshotTime + 600000).toISOString();
  const perp = { beat_id: beat, ticker: "BTC", observed_at: observed, mark_price: 95300, funding_rate: 0.0001,
    mark_history: [{ observed_at: new Date(snapshotTime - 600000).toISOString(), mark_price: 94800 }, { observed_at: observed, mark_price: 95300 }] };
  const desk = (row, now = snapshotTime) => renderDesk("crypto", false, {
    snapshotTime: now, hyperliquid: { status: "ready", generated_at: observed, valid_until: expiry, contracts: [], perps: [row] } });
  assert.match(desk(perp), /Bitcoin Hyperliquid perpetual mark prices in USD/);
  assert.doesNotMatch(desk(perp, Date.parse(expiry)), /class="tw-price-history"/);
  assert.doesNotMatch(desk({ ...perp, beat_id: "other" }), /class="tw-price-history"/);
  assert.doesNotMatch(desk({ ...perp, mark_history: [...perp.mark_history].reverse() }), /class="tw-price-history"/);
});
