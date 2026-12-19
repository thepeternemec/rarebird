import assert from "node:assert/strict";
import test from "node:test";
import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import ts from "typescript";
import React from "react";
import { renderToStaticMarkup } from "react-dom/server";

const require = createRequire(import.meta.url);
function loadTs(path, stubs = {}) {
  const text = readFileSync(new URL(path, import.meta.url), "utf8");
  const output = ts.transpileModule(text, { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022, jsx: ts.JsxEmit.ReactJSX } }).outputText;
  const module = { exports: {} };
  new Function("module", "exports", "require", output)(module, module.exports, name => stubs[name] ?? (name.endsWith(".css") ? {} : require(name)));
  return module.exports;
}
const Icon = () => React.createElement("span", { "aria-hidden": "true" });
const guidance = loadTs("../lib/investor-guidance.ts");
const guidanceCard = loadTs("../components/site/prediction-engine.tsx", {
  "@/lib/investor-guidance": guidance, "lucide-react": new Proxy({}, { get: () => Icon }),
});
const source = readFileSync(new URL("../components/site/hyperliquid-market-research.tsx", import.meta.url), "utf8");
const js = ts.transpileModule(source, { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022, jsx: ts.JsxEmit.ReactJSX } }).outputText;
const depth = loadTs("../lib/book-depth.ts");
const depthPanel = loadTs("../components/site/contract-depth.tsx", {
  "./share-discovery": { default: () => null },
  "@/lib/book-depth": depth, "@/lib/market-workspace": { hyperliquidWorkspaceHref: () => "/app/markets" },
});
const component = { exports: {} };
new Function("module", "exports", "require", js)(component, component.exports, name => {
  if (name === "react/jsx-runtime") return require("react/jsx-runtime");
  if (name === "lucide-react") return new Proxy({}, { get: () => Icon });
  if (name === "@rarebird/api") throw new Error("A type-only import reached runtime");
  if (name === "@/lib/market-workspace") return { safeHttpUrl: value => {
    try { const url = new URL(value); return ["http:", "https:"].includes(url.protocol) && !url.username && !url.password ? url.toString() : null; } catch { return null; }
  } };
  if (name === "@/lib/workspace-links") return { workspaceAssetHref: beat => `/app/crypto?beat=${beat}` };
  if (name === "@/lib/investor-guidance") return guidance;
  if (name === "./contract-depth") return depthPanel;
  if (name === "./crypto-mark") return loadTs("../components/site/crypto-mark.tsx");
  if (name === "./prediction-engine") return guidanceCard;
  throw new Error(`Unexpected import: ${name}`);
});
const Panel = component.exports.default;
const now = "2026-12-17T21:30:00.000Z";
const book = time => ({
  bids: [{ price_cents: 45.2, shares: 100, orders: 2 }, { price_cents: 45, shares: 50, orders: 1 }],
  asks: [{ price_cents: 52.6, shares: 40, orders: 1 }, { price_cents: 53.8, shares: 26, orders: 1 }, { price_cents: 54.9, shares: 50, orders: 4 }],
  observed: time,
});
function contract(extra = {}) {
  return {
    venue: "hyperliquid", key: "hyperliquid:76193:0", id: "hyperliquid:76193:0", outcome_id: 76193, side_index: 0, side_label: "Yes",
    coin: "#761930", asset_id: 100761930, underlying_symbol: "BTC", beat_id: "b_06c91290de1c", ticker: "BTC", asset_label: "Bitcoin",
    question: "Will the BTC Hyperliquid perp mark price be above $46000 at expiry?", threshold: "46000", expiry: "2026-12-18T09:30:00.000Z",
    side_labels: ["Yes", "No"], rule_hash: "abc123", rule: { kind: "recurring_price_binary", comparison: "above", settlement_kind: "mark",
      settlement_reference: "BTC Hyperliquid perp mark price at expiry", averaging_seconds: null, period: "1d",
      verified_against: "https://hyperliquid.gitbook.io/hyperliquid-docs/for-developers/api/info-endpoint" },
    venue_name: null, deployer: null, venue_url: null, source_url: "https://api.hyperliquid.xyz/info",
    observed_at: now, book_observed_at: now, valid_until: "2026-12-18T09:20:00.000Z",
    underlying: { venue: "hyperliquid", beat_id: "b_06c91290de1c", ticker: "BTC", label: "Bitcoin", observed_at: now, timestamp_basis: "receipt",
      mark_price: 46020, oracle_price: 44500, funding_rate: -0.0000037102, funding_interval_hours: 1, open_interest: 10000,
      open_interest_unit: "base_asset", day_notional_volume: 123456789.12, day_notional_volume_unit: "USD", source_url: "https://api.hyperliquid.xyz/info",
      move_percent: .6087, move_window_seconds: 600, positioning_changed: true, open_interest_change_percent: 3.2,
      open_interest_window_seconds: 600, open_interest_baseline_at: "2026-12-17T21:20:00.000Z" },
    book: book(now),
    quote: { best_bid_cents: 45.2, best_ask_cents: 52.6, midpoint_cents: 48.9, spread_cents: 7.4, best_bid_shares: 100, best_ask_shares: 40,
      offered_shares: 116, offered_unit: "shares", thin_book: { active: true, spread_above_3_cents: true, offered_below_100_shares: false },
      fill_estimate: { requested_shares: 100, filled_shares: 100, complete: true, total_cost_usdc: 53.694, average_price_cents: 53.694 } },
    signals: { near_threshold: { active: true, distance_percent: -.8, reference_price: 46020 },
      odds_moved: { change_pp: -1.2, from_midpoint_cents: 50.1, to_midpoint_cents: 48.9, elapsed_seconds: 600, from_observed_at: "2026-12-17T21:20:00.000Z", to_observed_at: now },
      underlying_move: { change_percent: .6087, elapsed_seconds: 600, from_observed_at: "2026-12-17T21:20:00.000Z", to_observed_at: now,
        from_mark_observed_at: "2026-12-17T21:20:00.000Z", to_mark_observed_at: now, aligned: true },
      worth_reviewing: { active: false, suppressed_by_thin_book: true } },
    ...extra,
  };
}
const evidence = extra => ({ beat_id: "b_06c91290de1c", ticker: "BTC", label: "Bitcoin", asset: "crypto", report_id: "r_test",
  title: "TEST ONLY Bitcoin demand update", url: "https://example.com/report", source: "TEST ONLY publisher", published_at: "2026-12-17T21:00:00.000Z",
  expires_at: "2026-12-18T09:00:00.000Z", scores: { identity: .97, relevance: .9, novelty: .6, materiality: .8 },
  model: "TEST MODEL", request_hash: "TEST HASH", scored_at: now, attention: null, ...extra });

test("Hyperliquid contract presents question, threshold, UTC expiry, spread, depth and exact fill estimate before detailed book", () => {
  const html = renderToStaticMarkup(React.createElement(Panel, { contract: contract(), evidence: [evidence()], feedState: "ready" }));
  assert.match(html, /Will the BTC Hyperliquid perp mark price be above \$46000 at expiry\?/);
  assert.match(html, /Threshold \$46000/); assert.match(html, /Expires <time[^>]+>Dec 18, 2026, 09:30 UTC<\/time>/);
  assert.match(html, /<strong>Yes<\/strong>/); assert.match(html, /Best bid<\/dt><dd>45\.2¢/); assert.match(html, /Best ask<\/dt><dd>52\.6¢/);
  assert.match(html, /Spread<\/dt><dd>7\.4¢/);
  assert.match(html, /Wide spread · only 40 shares at 52\.6¢/);
  assert.match(html, /100 shares · \$53\.694 USDC total/); assert.match(html, /53\.694¢ average fill · before fees/);
  assert.match(html, /Best .*settlement reference|Settlement reference<\/dt><dd>BTC Hyperliquid perp mark price at expiry/);
  assert.match(html, /None · point-in-time expiry mark/); assert.match(html, /Hyperliquid protocol/); assert.match(html, /side index 0/i);
  assert.match(html, /near threshold|Near threshold/); assert.match(html, /Thin book/); assert.match(html, /suppressed by liquidity/i);
  assert.match(html, /over 10 min ending Dec 17, 2026, 21:30 UTC/i);
  assert.match(html, /Prediction engine: BTC · Yes/); assert.match(html, /Setup blocked by liquidity/); assert.match(html, /Liquidity warning/);
  assert.match(html, /How this read is built/); assert.match(html, /Evidence quality/);
  assert.match(html, /<details class="hl-disclosure"><summary>Order book &amp; 100-share estimate/);
  assert.match(html, /<details class="hl-disclosure"><summary>Resolution rule &amp; provenance/);
  assert.doesNotMatch(html, /<details class="hl-disclosure" open/);
  assert.doesNotMatch(html, /<a[^>]+app\.hyperliquid\.xyz/);
  assert.match(html, /Open BTC workspace/);
  const question = html.indexOf("Will the BTC"); const briefSpread = html.indexOf("<span>Spread</span>"); const bookTitle = html.indexOf("Book &amp; 100-share estimate");
  assert.ok(question >= 0 && briefSpread > question && bookTitle > briefSpread);
});

test("accepted evidence is labeled asset-only, links the original and expiry, and never offers a Hyperliquid judge", () => {
  const html = renderToStaticMarkup(React.createElement(Panel, { contract: contract(), evidence: [evidence(), evidence({ report_id: "r_other", title: "TEST ONLY another report", url: "https://example.com/other" })], feedState: "ready" }));
  assert.match(html, /TEST ONLY publisher/); assert.match(html, /Dec 17, 2026, 21:00 UTC/); assert.match(html, /TEST ONLY Bitcoin demand update/);
  assert.match(html, /href="https:\/\/example\.com\/report"[^>]*>TEST ONLY Bitcoin demand update/);
  assert.match(html, /not verified as a match to this contract’s resolution rule/);
  assert.match(html, /Exact saved asset ID match only\. Contract resolution fit was not judged\./);
  assert.match(html, /Evidence expires/); assert.match(html, /other accepted asset headline/);
  assert.doesNotMatch(html, /Check market fit|Market fit checked|\/api\/markets\/judge/);
});

test("empty evidence, stale missing book, malformed links and no venue destination are honest", () => {
  const noBook = contract({ quote: null, book: null, venue_url: null, signals: {
    near_threshold: { active: false, distance_percent: null, reference_price: null }, odds_moved: null, underlying_move: null,
    worth_reviewing: { active: false, suppressed_by_thin_book: false } } });
  const html = renderToStaticMarkup(React.createElement(Panel, { contract: noBook, evidence: [], feedState: "ready" }));
  assert.match(html, /No current two-sided book is available/);
  assert.match(html, /Missing prices stay unavailable/);
  assert.match(html, /Order book unavailable/); assert.match(html, /No matched headline/);
  assert.doesNotMatch(html, /53\.694|Wide spread|average fill|100 shares/);
  assert.doesNotMatch(html, /href="[^"]*app\.hyperliquid\.xyz/);
  const loading = renderToStaticMarkup(React.createElement(Panel, { contract: noBook, evidence: [], feedState: "loading" }));
  assert.match(loading, /Reading stored reporting/); assert.doesNotMatch(loading, /No matched headline/);
  const unavailable = renderToStaticMarkup(React.createElement(Panel, { contract: noBook, evidence: [], feedState: "error" }));
  assert.match(unavailable, /Collected reporting is unavailable/);
  const unsafe = renderToStaticMarkup(React.createElement(Panel, { contract: contract(), evidence: [evidence({ url: "javascript:alert(1)" })], feedState: "ready" }));
  assert.match(unsafe, /TEST ONLY Bitcoin demand update/); assert.doesNotMatch(unsafe, /href="javascript:/i);
});

test("custom share sizes walk only visible asks, without rounding fractional capacity into a full fill", () => {
  const snapshot = book(now);
  assert.deepEqual(depth.estimateDepth(snapshot, 100), {
    complete: true, filled: 100, total: 53.694, average: 53.694,
    fills: [{ price: 52.6, shares: 40 }, { price: 53.8, shares: 26 }, { price: 54.9, shares: 34 }],
  });
  const partial = depth.estimateDepth(snapshot, 250);
  assert.equal(partial.filled, 116);
  assert.equal(partial.total, null);
  assert.equal(partial.average, null);
  assert.equal(depth.estimateDepth(snapshot, 50).total, 26.42);
  assert.equal(depth.estimateDepth(snapshot, 40).fills.length, 1);
  assert.equal(depth.estimateDepth(snapshot, 116).complete, true);
  assert.equal(depth.estimateDepth(snapshot, 117).complete, false);
  snapshot.asks = [{ price_cents: 50, shares: .9 }, { price_cents: 51, shares: .1 }];
  assert.equal(depth.estimateDepth(snapshot, 1).total, .501);
  snapshot.asks[1].shares = .09999999;
  assert.equal(depth.estimateDepth(snapshot, 1).total, null);
  for (const size of [-1, 0, .2, Infinity, NaN, 1000001]) assert.equal(depth.estimateDepth(snapshot, size), null);
  for (const broken of [null, { ...snapshot, asks: [] }, { ...snapshot, bids: snapshot.asks },
      { ...snapshot, asks: snapshot.asks.slice().reverse() }, { ...snapshot, asks: [{ shares: 0, price_cents: 55 }] }])
    assert.equal(depth.estimateDepth(broken, 1), null);
});
