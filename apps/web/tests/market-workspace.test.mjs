import assert from "node:assert/strict";
import test from "node:test";
import { readFileSync } from "node:fs";
import ts from "typescript";

function load(path, require = () => { throw new Error("unexpected runtime import"); }) {
  const source = readFileSync(new URL(path, import.meta.url), "utf8");
  const js = ts.transpileModule(source, { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 } }).outputText;
  const module = { exports: {} };
  new Function("module", "exports", "require", js)(module, module.exports, require);
  return module.exports;
}
const evidenceModule = load("../lib/prediction-evidence.ts");
const w = load("../lib/market-workspace.ts", name => {
  if (name === "./prediction-evidence") return evidenceModule;
  throw new Error(`Unexpected runtime import: ${name}`);
});

const now = Date.parse("2026-12-18T10:00:00Z");
const iso = delta => new Date(now + delta).toISOString();
const report = (extra = {}) => ({ beat_id: "b_06c91290de1c", ticker: "BTC", label: "Bitcoin", asset: "crypto", report_id: "r1",
  title: "Bitcoin developers publish a proposal", url: "https://example.com/r1", source: "Fixture", published_at: iso(-3600000), expires_at: iso(3600000),
  scores: { identity: .99, relevance: .9, novelty: .7, materiality: .8 }, model: null, request_hash: null, scored_at: null, attention: null, ...extra });
const contract = (extra = {}) => ({ venue: "hyperliquid", id: "hyperliquid:76193:0", key: "hyperliquid:76193:0", question: "Will BTC be above $46,000?",
  ticker: "BTC", asset_label: "Bitcoin", underlying_symbol: "BTC", beat_id: "b_06c91290de1c", threshold: "46000", side_label: "Yes", side_index: 0,
  expiry: iso(3600000), valid_until: iso(3600000), quote: { midpoint_cents: 52.5 }, ...extra });
const snapshot = (extra = {}) => ({ version: 1, venue: "hyperliquid", status: "ready", generated_at: iso(-1000), valid_until: iso(3600000),
  contracts: [contract()], perps: [], notes: [], source: {}, coverage: {}, diagnostics: {}, ...extra });

test("URL codec preserves venue, contract, side and the existing quick search q, with bounded round trips", () => {
  const state = { venue: "hyperliquid", contract: "hyperliquid:76193:0", side: 0, q: "BTC" };
  const encoded = w.marketUrlSearch(state);
  assert.equal(encoded, "q=BTC&venue=hyperliquid&contract=hyperliquid%3A76193%3A0&side=0");
  assert.deepEqual(w.parseMarketUrl("?" + encoded), { ...state, q: "BTC" });
  assert.equal(w.hyperliquidWorkspaceHref(contract()), "/app/markets?venue=hyperliquid&contract=hyperliquid%3A76193%3A0&side=0#hyperliquid-contract");
  for (const search of ["venue=hyperliquid&venue=polymarket", "venue=__proto__", "contract=" + "x".repeat(161), "side=99", "side=1.5", "q=" + "x".repeat(81)])
    assert.deepEqual(w.parseMarketUrl(search), { venue: "all", contract: null, side: null, q: search.startsWith("q=") ? "x".repeat(80) : "" });
  assert.equal(w.parseMarketUrl("?contract=polymarket%3Acondition&side=1").contract, "polymarket:condition");
  assert.equal(w.polymarketSelectionKey("x"), "polymarket:x");
  assert.equal(w.marketSelectionKey(w.asPolymarketMarket({ id: "x" })), "polymarket:x");
  assert.equal(w.marketSelectionKey(contract()), "hyperliquid:76193:0");
});

test("venue filtering precedes news-mode filtering and an exact valid contract outranks defaults", () => {
  const rows = [{ market: contract(), stories: [] }, { market: w.asPolymarketMarket({ id: "p1", outcomes: [{ name: "Yes", price: .5 }, { name: "No", price: .5 }] }), stories: [report()] }];
  assert.equal(w.filterVenueRows(rows, "hyperliquid").length, 1);
  assert.equal(w.chooseVisibleRow(rows, rows[1].market.selection_key, 1), rows[1]);
  assert.equal(w.chooseVisibleRow(rows, "missing", 0), rows[0]);
  assert.equal(w.chooseVisibleRow(rows, rows[1].market.selection_key, 5), rows[0]);
  assert.ok(w.matchesMarketQuery(rows[0].market, "HYPE") === false);
  assert.ok(w.matchesMarketQuery(rows[0].market, "46000") === true);
  assert.ok(w.matchesMarketQuery(rows[0].market, "bitcoin", []));
  assert.ok(w.matchesMarketQuery(rows[1].market, "Yes"));
  assert.ok(w.matchesMarketQuery(rows[1].market, "developers", rows[1].stories));
  assert.equal(w.polymarketSide(rows[1].market.outcomes, 1), 1);
  assert.equal(w.polymarketSide(rows[1].market.outcomes, 5), 0);
});

test("Hyperliquid evidence joins the exact asset ID, not a ticker alias, and dedupes reports and duplicate titles", () => {
  const rows = [report(), report({ beat_id: "b_edbc5b5af755", ticker: "ETH", label: "Ethereum" }),
    report({ report_id: "r2", title: "BITCOIN  developers publish a proposal" }), report({ report_id: "r3", title: "A different report" })];
  const result = w.venueEvidence(contract(), rows);
  assert.deepEqual(result.map(row => row.report_id), ["r1", "r3"]);
  assert.equal(result.length, 2);
  const original = structuredClone(rows);
  w.venueEvidence(contract(), rows);
  assert.deepEqual(rows, original);
});

test("shared snapshot parser accepts only its version and hides stale, future and unavailable observations", () => {
  assert.equal(w.parseHyperliquidSnapshot(null), null);
  assert.equal(w.parseHyperliquidSnapshot({ hyperliquid: snapshot({ version: 2 }) }), null);
  assert.equal(w.parseHyperliquidSnapshot({ hyperliquid: snapshot({ contracts: "bad" }) }), null);
  assert.equal(w.parseHyperliquidSnapshot({ hyperliquid: snapshot({ contracts: [contract(), contract(), contract()] }) }), null);
  assert.ok(w.parseHyperliquidSnapshot({ hyperliquid: snapshot() }));
  assert.equal(w.hyperliquidAt(snapshot(), now).contracts.length, 1);
  assert.equal(w.hyperliquidAt(snapshot({ status: "unavailable" }), now), null);
  assert.equal(w.hyperliquidAt(snapshot({ valid_until: iso(0) }), now), null);
  assert.equal(w.hyperliquidAt(snapshot({ generated_at: iso(1) }), now), null);
  const current = w.hyperliquidAt(snapshot(), now);
  assert.equal(current.contracts.length, 1);
  assert.equal(w.contractIsCurrent(contract({ expiry: iso(0) }), now), false);
  assert.equal(w.contractIsCurrent(contract(), now), true);
});

test("external links allow only credential-free HTTP(S) destinations", () => {
  assert.equal(w.safeHttpUrl("https://example.com/report"), "https://example.com/report");
  for (const value of ["javascript:alert(1)", "data:text/html,x", "https://user:pass@example.com/x", "https://example.com/\n", "", null, "ftp://example.com/x"])
    assert.equal(w.safeHttpUrl(value), null);
});

test("asset shortcuts find related questions without treating a substring or the venue name as an asset", () => {
  const poly = { venue: "polymarket", question: "Bitcoin above the threshold?", outcomes: [] };
  assert.ok(w.matchesMarketQuery(poly, "$BTC"));
  assert.ok(w.matchesMarketQuery({ ...poly, question: "Will ETH move?" }, "Ethereum"));
  assert.equal(w.matchesMarketQuery({ ...poly, question: "Who wins the election in Seoul?" }, "eth"), false);
  assert.equal(w.matchesMarketQuery({ ...poly, question: "When will it resolve?" }, "SOL"), false);
  assert.equal(w.matchesMarketQuery(contract({ question: "BTC Hyperliquid price" }), "HYPE"), false);
});
