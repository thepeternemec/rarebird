import assert from "node:assert/strict";
import test from "node:test";
import { readFileSync, existsSync } from "node:fs";
import { createRequire } from "node:module";
import path from "node:path";
import { fileURLToPath } from "node:url";
import ts from "typescript";
import React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import * as contracts from "@rarebird/contracts";

const require = createRequire(import.meta.url);
const root = fileURLToPath(new URL("../", import.meta.url));
const cache = new Map();
function resolveLocal(name, from) {
  const target = name.startsWith("@/") ? path.join(root, name.slice(2)) : path.resolve(path.dirname(from), name);
  for (const candidate of [target, target + ".ts", target + ".tsx", path.join(target, "index.ts"), path.join(target, "index.tsx")])
    if (existsSync(candidate) && !candidate.endsWith("/")) return candidate;
  throw new Error(`Cannot resolve ${name} from ${from}`);
}
function load(file) {
  if (cache.has(file)) return cache.get(file).exports;
  const module = { exports: {} }; cache.set(file, module);
  const source = readFileSync(file, "utf8");
  const output = ts.transpileModule(source, { compilerOptions: {
    module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022, jsx: ts.JsxEmit.ReactJSX, esModuleInterop: true,
  } }).outputText;
  new Function("module", "exports", "require", output)(module, module.exports, name => {
    if (name.endsWith(".css")) return {};
    if (name === "@rarebird/contracts" || name === "@rarebird/contracts/attention-assessment") return contracts;
    if (name === "lucide-react") return new Proxy({}, { get: () => () => null });
    if (name.startsWith("@rarebird/api")) return {};
    if (name.startsWith("@/") || name.startsWith(".")) return load(resolveLocal(name, file));
    return require(name);
  });
  return module.exports;
}

const openings = load(path.join(root, "lib/prediction-openings.ts"));
const AT = "2026-11-30T15:00:00.000Z", NOW = Date.parse("2026-11-30T15:00:10Z");
const row = (asset) => {
  const crypto = asset === "crypto";
  return {
    policy: "combined-asset-attention", version: "1", id: `TEST_ONLY_${asset}`, beat_id: crypto ? "b_06c91290de1c" : "b_bb964843350e",
    ticker: crypto ? "BTC" : "NVDA", label: crypto ? "Bitcoin" : "NVIDIA", asset,
    attention_score: 72.5, score_kind: "heuristic_attention_not_probability",
    what_changed: `TEST ONLY ${asset} measured move with reported demand update.`, why_now: "TEST ONLY fresh market and reporting evidence warrant investigation.",
    invalidation: "TEST ONLY a corrected report or reversal would change this assessment.", finding: "news_supported_move",
    created_at: AT, evaluated_at: AT, expires_at: "2026-11-30T15:01:00.000Z", input_hash: "TEST_ONLY_hash",
    market: { id: "TEST_ONLY_market", observed_at: AT, window_start: "2026-11-30T14:55:00.000Z", window_end: AT, known_at: AT,
      expires_at: "2026-11-30T15:01:00.000Z", source: "TEST ONLY market", source_url: "https://example.test/market",
      scope: "TEST ONLY bounded market", direction: "up", return_percent: 1.5, relative_return_percent: 1, residual_z: null,
      relative_volume: 2, volatility_ratio: null, spread_bps: 5, unusual: true, detector: "TEST_ONLY_detector",
      baseline_status: "ready", reasons: ["TEST ONLY measured change"] },
    news: [{ report_id: `TEST_ONLY_${asset}_report`, title: `TEST ONLY ${asset} demand update`, url: `https://example.test/${asset}/report`,
      source: "TEST ONLY publisher", published_at: "2026-11-30T14:58:00.000Z", known_at: AT, identity: .98, relevance: .95,
      novelty: .8, materiality: .9, cluster_reports: 1 }],
    news_coverage: "TEST ONLY partial reporting",
    jev: { model: "jev-1.14.0", request_hash: "TEST_ONLY_request_hash", request_id: "TEST_ONLY_request",
      scores: { meaningful: .9, current_attention: .8, news_significance: .8, market_support: .9, contradiction: .1 } },
    limitations: ["TEST ONLY incomplete coverage; not a forecast."],
  };
};
const feed = () => ({ status: "partial", generated_at: AT, valid_until: "2026-11-30T15:01:00.000Z", policy: "combined-asset-attention", version: "1",
  ranking: [row("equity"), row("crypto")],
  coverage: { candidate_assets: 3, evaluated_assets: 2, market_assets: 2, news_assets: 2, excluded_assets: 0, truncated: false,
    worker_status: "partial", worker_last_success_at: AT },
  limitations: ["TEST ONLY offline fixture. No providers or models contacted."] });
const market = () => ({ id: "TEST_ONLY_PM", active: true, closed: false, question: "Will Bitcoin trade above $100,000 by December 2027?",
  slug: "bitcoin-100k", category: null, end_date: "2027-12-31T00:00:00.000Z", resolution_source: "TEST ONLY",
  volume_24h: 5000, liquidity: 100, best_bid: .52, best_ask: .54, price_change_1d: .02,
  description: "Resolves yes if Bitcoin trades above the threshold.", outcomes: [{ name: "Yes", price: .55 }, { name: "No", price: .45 }] });
const hyper = () => ({
  version: 1, venue: "hyperliquid", status: "ready", generated_at: AT, valid_until: "2026-11-30T16:00:00.000Z",
  source: { read_only: true }, notes: [], coverage: { contracts: 1, contexts: 1 }, perps: [], diagnostics: { requests: 0, bytes: 0, duration_ms: 0, dropped_rows: 0 },
  contracts: [{ venue: "hyperliquid", id: "hyperliquid:1:0", key: "hyperliquid:1:0", outcome_id: 1, side_index: 0, side_label: "Yes",
    beat_id: "b_06c91290de1c", ticker: "BTC", asset_label: "Bitcoin",
    question: "Will BTC Hyperliquid perp mark price be above $46000 at expiry?", threshold: "46000", expiry: "2026-12-01T09:30:00.000Z",
    rule_hash: "TEST_ONLY_hash", rule: { comparison: "above", settlement_kind: "mark", settlement_reference: "TEST ONLY", averaging_seconds: null, period: "1d" },
    observed_at: AT, book_observed_at: AT, valid_until: "2026-11-30T16:00:00.000Z",
    quote: { midpoint_cents: 48.9, spread_cents: 7.4, best_bid_cents: 45.2, best_ask_cents: 52.6, best_ask_shares: 40, offered_shares: 116,
      thin_book: { active: true, spread_above_3_cents: true, offered_below_100_shares: false },
      fill_estimate: { requested_shares: 100, filled_shares: 100, complete: true, total_cost_usdc: 53.694, average_price_cents: 53.694 } },
    signals: { near_threshold: { active: true, distance_percent: -.8, reference_price: 46020 },
      odds_moved: { change_pp: -1.2, elapsed_seconds: 600 }, underlying_move: { change_percent: .6087, elapsed_seconds: 600, aligned: true },
      worth_reviewing: { active: false, suppressed_by_thin_book: true } } }],
});
const marketBody = () => ({ generated_at: AT, markets: [market()], hyperliquid: hyper() });

test("the unified feed joins both asset classes, Polymarket stories and Hyperliquid contracts in one bounded order", () => {
  const built = openings.buildOpeningFeed(feed(), marketBody(), NOW);
  assert.equal(built.attentionAvailable, true); assert.equal(built.marketsAvailable, true); assert.equal(built.hyperliquidAvailable, true);
  assert.deepEqual(new Set(built.candidates.map(row => row.kind)), new Set(["stock", "crypto", "polymarket", "hyperliquid"]));
  assert.equal(built.totalAvailable, 4); assert.ok(built.candidates.length <= 6);
  assert.equal(new Set(built.candidates.map(row => row.id)).size, built.candidates.length);
  for (const candidate of built.candidates) {
    assert.ok(candidate.guidance.headline && candidate.guidance.why && candidate.guidance.nextCheck && candidate.guidance.risk);
    assert.ok(candidate.marketValue); assert.ok(candidate.evidence.length <= 3); assert.ok(candidate.href.startsWith("/app/"));
  }
  assert.ok(built.candidates.some(row => row.kind === "polymarket" && row.title.startsWith("Will Bitcoin")));
  assert.ok(built.candidates.some(row => row.kind === "hyperliquid" && row.marketValue === "48.9¢"));
  assert.equal(built.candidates.filter(row => row.kind === "stock" || row.kind === "crypto").length, 2);
  assert.equal(openings.openingCandidateById(built, "asset:b_bb964843350e").subject, "NVDA");
});

test("expired snapshots are withheld and a missing venue never removes healthy candidates", () => {
  const afterAttention = Date.parse("2026-11-30T15:02:00Z");
  const stale = openings.buildOpeningFeed(feed(), marketBody(), afterAttention);
  assert.equal(stale.attentionAvailable, false); assert.equal(stale.hyperliquidAvailable, true);
  assert.ok(stale.candidates.every(row => row.kind === "hyperliquid"));
  assert.equal(stale.candidates.length, 1);
  const noMarket = openings.buildOpeningFeed(feed(), { generated_at: AT, markets: [] }, NOW);
  assert.equal(noMarket.marketsAvailable, false); assert.equal(noMarket.attentionAvailable, true);
  assert.ok(noMarket.candidates.some(row => row.kind === "stock"));
  const afterAll = openings.buildOpeningFeed(feed(), marketBody(), Date.parse("2026-12-02T00:00:00Z"));
  assert.equal(afterAll.candidates.length, 0);
});

test("accepted headline-only discoveries keep an asset class visible when no combined assessment exists", () => {
  const data = feed(), crypto = row("crypto"), report = crypto.news[0];
  data.ranking = [row("equity")];
  data.news_discoveries = [{ beat_id: crypto.beat_id, ticker: crypto.ticker, label: crypto.label, asset: "crypto",
    known_at: AT, expires_at: "2026-11-30T15:01:00.000Z", priority: 48,
    score_kind: "heuristic_evidence_priority_not_probability",
    report: { ...report, model: "jev-1.14.0", request_hash: "TEST_ONLY_hash", scored_at: AT,
      product: .7, recency_weight: .9, contribution: .6 } }];
  const built = openings.buildOpeningFeed(data, { generated_at: AT, markets: [] }, NOW);
  const cryptoRow = built.candidates.find(item => item.kind === "crypto");
  assert.ok(cryptoRow, "headline-only crypto remains visible");
  assert.equal(cryptoRow.guidance.verdict, "Headline to verify");
  assert.equal(cryptoRow.guidance.quality, "unverified");
  assert.equal(cryptoRow.marketValue, "Headline only");
  assert.equal(cryptoRow.evidence.length, 1);
});

test("the live candidate index answers user questions by ticker, market title and link, not only by the six displayed cards", () => {
  const built = openings.buildOpeningFeed(feed(), marketBody(), NOW);
  assert.equal(built.allCandidates.length, 4);
  const single = { ...built.allCandidates[0], kind: "stock", subject: "M" };
  assert.deepEqual(openings.searchOpeningCandidates([...built.allCandidates, single], "$M"), [single]);
  assert.equal(openings.searchOpeningCandidates(built.allCandidates, "NVDA")[0].kind, "stock");
  assert.equal(openings.searchOpeningCandidates(built.allCandidates, "Will Bitcoin trade above $100,000")[0].kind, "polymarket");
  assert.ok(openings.searchOpeningCandidates(built.allCandidates, "https://polymarket.com/event/test/bitcoin-100k").some(row => row.kind === "polymarket"));
  assert.equal(openings.searchOpeningCandidates(built.allCandidates, "is this a right one?").length, 0);
  assert.equal(openings.searchOpeningCandidates(built.allCandidates, "ETH").length, 0);
  assert.ok(openings.openingCandidateById(built, built.candidates[built.candidates.length - 1].id), "all indexed candidates can be opened, not only the six cards");
});

const Frontpage = load(path.join(root, "components/site/prediction-frontpage.tsx")).default;

test("homepage previews markets and the app keeps its full signal search", () => {
  const Landing = load(path.join(root, "components/site/home-signals.tsx"));
  const home = renderToStaticMarkup(React.createElement(Landing.default));
  assert.match(home, /Market feed/);
  assert.match(home, /Matching reports to markets/);
  assert.match(home, /Compare venues/);
  assert.match(home, /Stocks &amp; crypto/);
  assert.match(home, /id="openings"/);
  assert.doesNotMatch(home, /<h1|of-pipeline|of-orbit|One opening|Astra|<form/);
  const app = renderToStaticMarkup(React.createElement(Frontpage));
  assert.match(app, /<h1[^>]*>Market attention<\/h1>/);
  assert.match(app, /News discoveries and market moves, together\..*Selected with .*TypeSafe AI/);
  assert.match(app, /Ask your own question/);
  const [card] = openings.buildOpeningFeed(feed(), marketBody(), NOW).allCandidates.filter(c => c.kind === "polymarket");
  const second = { ...card, id: "same-story" };
  assert.deepEqual(Landing.distinctMarkets([card, second]), [card]);
});

test("Market attention includes price-only findings with news and excludes standalone contracts", () => {
  const {marketAttention, storyIndex} = load(path.join(root, "lib/signal-desk.ts"));
  const data = feed();
  const moving = data.ranking[0];
  moving.news = [];
  moving.lead_report_id = null;
  moving.finding = "unexplained_move";
  const all = openings.buildOpeningFeed(data, marketBody(), NOW).allCandidates;
  const {ranked, measured, news} = marketAttention(all, storyIndex(all, NOW).stories);
  assert.deepEqual(ranked.map(r => r.subject).sort(), ["BTC","NVDA"]);
  assert.equal(measured.length, 2);
  assert.equal(news.length, 1);
  const nvda = ranked.find(r => r.subject === "NVDA");
  assert.equal(nvda.assessment.score, 72.5);
  assert.equal(nvda.evidence.length, 0);
  const Context = load(path.join(root, "components/site/report-context.tsx")).default;
  const html = renderToStaticMarkup(React.createElement(Context, { row:nvda, positions:[], now:NOW, feed:data }));
  assert.match(html, /72\.5/);
  assert.match(html, /1\.50%/);
  assert.doesNotMatch(html, /Novelty|Materiality/);
  assert.deepEqual(marketAttention(all.filter(c=>c.kind==="hyperliquid"), []).ranked, []);
});

test("the app entry page now renders the unified opening instead of redirecting to a single market", async () => {
  const source = readFileSync(new URL("../app/(site)/app/page.tsx", import.meta.url), "utf8");
  assert.match(source, /PredictionFrontpage \/>/);
  assert.match(source, /legacyResearchHref\(query\)/);
  const nav = readFileSync(new URL("../components/site/home-navigation.tsx", import.meta.url), "utf8");
  assert.match(nav, /href="\/app"[^>]*>Discover<\/Link>/);
});

test("openings use only the latest accepted reports for the exact asset, even when the assessment still lists older headlines", () => {
  const data = feed(), asset = data.ranking[1], report = asset.news[0];
  const rejected = [
    { identity: .89 }, { relevance: .64 }, { materiality: .39 }, { novelty: 2 },
    { published_at: "2026-11-30T03:00:00Z" }, { known_at: "2026-11-30T15:00:55Z" },
    { scored_at: "invalid" }, { url: "javascript:alert(1)" },
  ].map((patch, i) => ({ ...report, title: "Discard " + i, report_id: "bad_" + i, ...patch }));
  asset.what_changed = "Discard prose based on a rejected report";
  asset.news = [...rejected, report, { ...report, report_id: "syndicated" }];
  const built = openings.buildOpeningFeed(data, marketBody(), NOW);
  const btc = built.allCandidates.find(item => item.kind === "crypto");
  assert.deepEqual(btc.evidence.map(item => item.report_id), [report.report_id]);
  assert.equal(btc.title, report.title);
  assert.match(btc.guidance.evidenceNote, /1 accepted report/);
  assert.doesNotMatch(JSON.stringify(built.allCandidates), /Discard/);
  data.news_discoveries = [{ ...asset, priority: 91, report: { ...report, identity: .01, scored_at: AT } }];
  const newer = openings.buildOpeningFeed(data, {}, NOW).allCandidates.find(item => item.kind === "crypto");
  assert.ok(!newer?.evidence.some(r => r.report_id === report.report_id));
});

test("a stale move cannot supply market context, and candidate expiry follows its first input deadline", () => {
  const data = feed(), asset = data.ranking[1];
  asset.market.expires_at = AT;
  asset.news[0].published_at = "2026-11-30T03:00:45.000Z";
  const built = openings.buildOpeningFeed(data, marketBody(), NOW);
  const btc = built.allCandidates.find(item => item.kind === "crypto");
  assert.equal(btc.marketValue, "No measured move");
  assert.equal(btc.change, null);
  assert.equal(btc.expiresAt, "2026-11-30T15:00:45.000Z");
  assert.equal(built.validUntil, btc.expiresAt);
  const refreshed = openings.buildOpeningFeed(data, marketBody(), Date.parse(btc.expiresAt));
  assert.ok(!refreshed.allCandidates.some(item => item.title === asset.news[0].title));
});

test("closed and duplicated markets cannot become paid openings and different settlement rules stay distinct", () => {
  const body = marketBody(), contract = body.hyperliquid.contracts[0];
  contract.rule = { ...contract.rule, settlement_kind: "twap", averaging_seconds: 300, settlement_reference: "BTC index" };
  body.markets.push({ ...market(), id: "closed", closed: true }, market());
  const built = openings.buildOpeningFeed(feed(), body, NOW);
  assert.equal(built.allCandidates.filter(x => x.kind === "polymarket").length, 1);
  assert.equal(openings.openingCandidateById(built, "polymarket:closed"), undefined);
  const hip = built.allCandidates.find(x => x.kind === "hyperliquid");
  assert.match(hip.positiveCase, /300.second TWAP/i);
  assert.match(hip.positiveCase, /BTC index/);
  assert.doesNotMatch(hip.positiveCase, /perp mark/);
  assert.ok(Date.parse(hip.expiresAt) <= Date.parse(contract.valid_until));
});

test("Polymarket opening carries the actual resolution terms and rejects stale venue quotes in isolation", () => {
  const body = marketBody();
  const candidate = openings.buildOpeningFeed(feed(), body, NOW).allCandidates.find(row => row.kind === "polymarket");
  assert.equal(candidate.resolution.rules, market().description);
  assert.equal(candidate.resolution.source, market().resolution_source);
  assert.equal(candidate.resolution.endsAt, market().end_date);
  body.generated_at = new Date(NOW - 300_000).toISOString();
  const built = openings.buildOpeningFeed(feed(), body, NOW);
  assert.deepEqual(new Set(built.availableKinds), new Set(["stock", "crypto", "hyperliquid"]));
  body.hyperliquid.contracts[0].book_observed_at = new Date(NOW + 1000).toISOString();
  assert.deepEqual(new Set(openings.buildOpeningFeed(feed(), body, NOW).availableKinds), new Set(["stock", "crypto"]));
});

test("a fresh filing can lead a full page of movers, then lose promotion without losing the source", () => {
  const data = feed(), asset = row("crypto");
  data.ranking = Array.from({ length: 5 }, (_, i) => ({ ...asset, beat_id: "other-" + i, ticker: "T" + i, attention_score: 99 }));
  const report = { ...asset.news[0], report_id: "new-filing", title: "Bitcoin ETF filing enters SEC review",
    product: .8, recency_weight: 1, contribution: .8, model: "TEST_ONLY", request_hash: "test", scored_at: AT };
  const development = { report_id: report.report_id, published_at: report.published_at, phase: "developing",
    priority: 58, valid_until: new Date(NOW + 15_000).toISOString(), next_check: "Read the filing.", prior_report_id: null };
  data.news_discoveries = [{ ...asset, report, development, known_at: AT, priority: 50 }];
  const first = openings.buildOpeningFeed(data, marketBody(), NOW);
  assert.equal(first.candidates[0].subject, "BTC");
  assert.equal(first.candidates[0].guidance.nextCheck, "Read the filing.");
  assert.equal(first.candidates[0].evidence[0].report_id, "new-filing");
  assert.equal(first.candidates[0].change, null);
  const {pulseEntries}=load(path.join(root,"lib/market-reactions.ts"));
  const leads = pulseEntries([],first.allCandidates,NOW);
  assert.equal(leads.length,1);
  assert.equal(leads[0].report.report_id,"new-filing");
  assert.equal(leads[0].watchTarget.id,"asset:"+asset.beat_id);
  assert.equal(pulseEntries([],first.allCandidates,NOW+15_000).length,0);
  for(const phase of ["moving",undefined]){
    const stale=first.allCandidates.map(r=>({...r,development:phase?{...r.development,phase}:undefined}));
    assert.equal(pulseEntries([],stale,NOW).length,0);
  }
  assert.equal(first.validUntil, development.valid_until);
  assert.equal(openings.searchOpeningCandidates(first.allCandidates, "What’s hot in crypto?").length, 1);
  assert.equal(openings.searchOpeningCandidates(first.allCandidates, "What’s hot in stocks?").length, 0);
  const later = openings.buildOpeningFeed(data, marketBody(), NOW + 15_000);
  assert.equal(openings.searchOpeningCandidates(later.allCandidates, "What's developing?").length, 0);
  assert.ok(later.allCandidates.some(x => x.title === report.title));
});

test("moves rounding to zero have no directional sign or color in cards or evidence", () => {
  for (const [move, value, direction] of [[-.00113, "0.00%", "flat"], [.00113, "0.00%", "flat"], [-.012, "-0.01%", "down"], [.012, "+0.01%", "up"]]) {
    const snapshot = feed();
    snapshot.ranking[1].market.return_percent = move;
    const card = openings.buildOpeningFeed(snapshot, null, NOW).candidates.find(c => c.kind === "crypto");
    assert.equal(card.marketValue, value);
    assert.equal(card.changeDirection, direction);
    assert.ok(card.guidance.evidenceNote.endsWith(`move ${value}`));
  }
});

const desk = load(path.join(root, "lib/signal-desk.ts"));

test("a paired non-lead can head Discover independently, then lose only the pairing at its deadline", () => {
  const data = feed(), [stock, btc] = data.ranking;
  const development = report => ({ report_id: report.report_id, published_at: report.published_at, phase: "developing",
    priority: 90, valid_until: data.valid_until, next_check: "Read the filing.", prior_report_id: null });
  stock.development = development(stock.news[0]);
  const report = { ...btc.news[0], report_id: "filing", title: "Issuer files revised Bitcoin ETF terms",
    published_at: "2026-11-30T14:55:30.000Z", scored_at: AT };
  const pairing = { venues: ["polymarket"], observed_at: AT, valid_until: new Date(NOW + 15_000).toISOString() };
  btc.lead_report_id = btc.news[0].report_id;
  btc.news.push(report);
  data.news_discoveries = [{ ...btc, report, known_at: AT, priority: 5, development: { ...development(report), priority: 5, pairing } }];
  const built = openings.buildOpeningFeed(data, marketBody(), NOW);
  const candidate = built.allCandidates[0];
  assert.equal(candidate.evidence[0].report_id, report.report_id);
  assert.equal(candidate.change, null);
  assert.equal(candidate.evidence[0].attention, null);
  assert.equal(built.validUntil, pairing.valid_until);
  assert.ok(built.allCandidates.slice(1).every(row => !row.development?.pairing));
  const { stories } = desk.storyIndex(built.allCandidates, NOW);
  assert.equal(stories[0], candidate);
  const { pulseEntries } = load(path.join(root, "lib/market-reactions.ts"));
  const otherMarket = { key: "another-contract", asset: candidate, news: { item: candidate.evidence[0] } };
  const leads = pulseEntries([otherMarket], stories, NOW);
  assert.equal(leads[0].report.report_id, report.report_id);
  assert.equal(leads[1], otherMarket);
  const Pulse = load(path.join(root, "components/site/market-pulse.tsx")).default;
  const Context = load(path.join(root, "components/site/report-context.tsx")).default;
  for (const html of [renderToStaticMarkup(React.createElement(Pulse, { rows: [leads[0]], saved: new Set() })),
    renderToStaticMarkup(React.createElement(Context, { row: candidate, feed: data, positions: [], now: NOW }))]) {
    assert.match(html, /Polymarket/);
    assert.match(html, /0\.5%/);
    assert.match(html, /2 points/);
    assert.doesNotMatch(html, /No paired|Report only|No verified price window|Yes odds/);
  }
  const later = openings.buildOpeningFeed(data, marketBody(), NOW + 15_000);
  assert.equal(later.allCandidates[0].kind, "stock");
  assert.equal(later.allCandidates.find(row => row.kind === "crypto").evidence[0].report_id, btc.lead_report_id);
  btc.finding = "conflicting_evidence";
  assert.ok(openings.buildOpeningFeed(data, marketBody(), NOW).allCandidates.every(row => !row.development?.pairing));
});

test("pairing follows the exact current lead and expires before the underlying report", () => {
  const data = feed(), btc = data.ranking[1], report = btc.news[0];
  const pairing = { venues: ["hyperliquid", "polymarket"], observed_at: AT, valid_until: new Date(NOW + 10_000).toISOString() };
  const d = { report_id: report.report_id, published_at: report.published_at, phase: "developing", priority: 5,
    valid_until: data.valid_until, next_check: "Read the filing.", prior_report_id: null, pairing };
  const current = (patch, now = NOW) => {
    btc.development = { ...d, ...patch };
    return openings.buildOpeningFeed(data, null, now).allCandidates.find(row => row.kind === "crypto");
  };
  assert.deepEqual(current({}).development.pairing, pairing);
  const later = current({}, NOW + 10_000);
  assert.equal(later.development.phase, "developing");
  assert.equal(later.development.pairing, undefined);
  for (const patch of [{ phase: "moving" }, { report_id: "wrong" }, { published_at: AT },
    { pairing: { ...pairing, observed_at: new Date(NOW + 1).toISOString() } }, { pairing: { ...pairing, venues: [] } }]) {
    assert.equal(current(patch).development?.pairing, undefined);
  }
});

test("minute price checks stay distinct from sampled odds and only appear on the paired report", () => {
  const data = feed(), btc = data.ranking[1], report = btc.news[0];
  report.published_at = "2026-11-30T14:55:30.000Z";
  const prices = { source: "hyperliquid_perp", from: "2026-11-30T14:55:00.000Z", through: AT, count: 6, range_percent: .178 };
  const pairing = { venues: ["polymarket"], observed_at: "2026-11-30T14:59:54.000Z",
    valid_until: new Date(NOW + 15_000).toISOString() };
  const current = (patch, now = NOW) => {
    btc.development = { phase: "developing", report_id: report.report_id, published_at: report.published_at,
      priority: 80, valid_until: data.valid_until, prior_report_id: null, next_check: "Read the filing.",
      pairing: { ...pairing, minute_prices: { ...prices, ...patch } } };
    return openings.buildOpeningFeed(data, null, now).allCandidates.find(row => row.kind === "crypto");
  };
  const candidate = current({});
  const { pulseEntries } = load(path.join(root, "lib/market-reactions.ts"));
  const Pulse = load(path.join(root, "components/site/market-pulse.tsx")).default;
  const Context = load(path.join(root, "components/site/report-context.tsx")).default;
  for (const html of [renderToStaticMarkup(React.createElement(Pulse, { rows: pulseEntries([], [candidate], NOW), saved: new Set() })),
    renderToStaticMarkup(React.createElement(Context, { row: candidate, feed: data, positions: [], now: NOW }))]) {
    assert.match(html, /Hyperliquid perp range · 0\.18%/);
    assert.match(html, /6 one-minute closes/);
    assert.match(html, /14:55–15:00 UTC/);
    assert.match(html, /Sampled odds on Polymarket/);
    assert.match(html, /14:59 UTC/);
    assert.match(html, /2 points/);
    assert.doesNotMatch(html, /one-minute odds|continuous|no move/i);
  }
  assert.equal(desk.storyPairing(current({ range_percent: .49999 }), NOW).minute.range, "Under 0.5%");
  assert.equal(desk.storyPairing(current({ range_percent: .001 }), NOW).minute.range, "Under 0.01%");
  assert.equal(current({}, NOW + 15_000).development.pairing, undefined);
  for (const bad of [{ count: 5 }, { source: "other" }, { range_percent: -.1 }, { range_percent: .5 },
    { from: "2026-11-30T14:56:00.000Z", count: 5 }, { from: report.published_at },
    { through: "2026-11-30T14:56:00.000Z", count: 2 }, { through: "2026-11-30T15:01:00.000Z", count: 7 }]) {
    assert.equal(current(bad).development.pairing, undefined);
  }
});

test("stock and coin snapshot watches identify their source and expire without implying minute coverage", () => {
  const Context = load(path.join(root, "components/site/report-context.tsx")).default;
  for (const kind of ["stock", "crypto"]) {
    const data = feed(), target = data.ranking[kind === "stock" ? 0 : 1], report = target.news[0];
    target.market = null;
    const until = new Date(NOW + 15_000).toISOString();
    const current = (patch, now = NOW) => {
      target.development = { phase: "developing", report_id: report.report_id, published_at: report.published_at,
        priority: 8, valid_until: data.valid_until, prior_report_id: null, next_check: "Check the announcement.",
        sample_watch: { beat_id: target.beat_id, source: kind === "stock" ? "alpaca_iex" : "coingecko",
          observations: ["2026-11-30T14:50:00.000Z", AT], valid_until: until, range_percent: .21, ...patch } };
      return openings.buildOpeningFeed(data, null, now).allCandidates.find(row => row.kind === kind);
    };
    const candidate = current({});
    assert.equal(candidate.expiresAt, until);
    assert.equal(desk.storyPairing(candidate, NOW), undefined);
    const html = renderToStaticMarkup(React.createElement(Context, { row: candidate, feed: data, positions: [], now: NOW }));
    assert.match(html, /Sampled range/);
    assert.match(html, /0\.21%/);
    assert.match(html, kind === "stock" ? /2 Alpaca IEX prices/ : /2 CoinGecko prices/);
    assert.match(html, /Odds unverified/);
    assert.doesNotMatch(html, /1m close|one-minute|Early signal/);
    assert.equal(current({}, NOW + 15_000).development.sample_watch, undefined);
    for (const bad of [{ beat_id: "unrelated" }, { range_percent: .5 }, { source: kind === "stock" ? "coingecko" : "alpaca_sip" },
      { observations: [AT] }, { observations: [report.published_at, AT] }, { observations: ["2026-11-30T14:40:00.000Z", AT] },
      { observations: [AT, until] }, { observations: ["2026-11-30T14:56:00.000Z", report.published_at] }]) {
      assert.equal(current(bad).development.sample_watch, undefined);
    }
  }
});

test("price watch leads ordinary news with its own deadline and never implies verified odds", () => {
  const data = feed(), btc = data.ranking[1], report = btc.news[0];
  report.published_at = "2026-11-30T14:55:30.000Z";
  const minute_prices = { source: "hyperliquid_perp", from: "2026-11-30T14:55:00.000Z", through: AT, count: 6, range_percent: .178 };
  const until = new Date(NOW + 15_000).toISOString();
  const current = (patch, now = NOW) => {
    btc.development = { phase: "developing", report_id: report.report_id, published_at: report.published_at,
      priority: 8, valid_until: data.valid_until, prior_report_id: null, next_check: "Read the filing.",
      price_watch: { valid_until: until, minute_prices: { ...minute_prices, ...patch } } };
    return openings.buildOpeningFeed(data, null, now).allCandidates.find(row => row.kind === "crypto");
  };
  const candidate = current({});
  assert.equal(desk.storyPairing(candidate, NOW), undefined);
  assert.equal(candidate.expiresAt, until);
  const news = { ...candidate, id: "just-news", development: { ...candidate.development, price_watch: undefined },
    evidence: [{ ...candidate.evidence[0], report_id: "just-news", title: "Solana amendments enter review", published_at: AT }] };
  assert.equal(desk.storyIndex([news, candidate], NOW).stories[0].id, candidate.id);
  const { pulseEntries } = load(path.join(root, "lib/market-reactions.ts"));
  const Pulse = load(path.join(root, "components/site/market-pulse.tsx")).default;
  const html = renderToStaticMarkup(React.createElement(Pulse, {rows: pulseEntries([], [candidate], NOW), saved: new Set()}));
  assert.match(html, /Price watch/);
  assert.match(html, /0\.18% across 6 one-minute closes/);
  assert.match(html, /Odds unverified/);
  assert.doesNotMatch(html, /Early signal|Price \+ odds|Sampled odds/);
  for (const bad of [{ count: 2 }, { range_percent: .5 }, { from: report.published_at }])
    assert.equal(current(bad).development.price_watch, undefined);
  assert.equal(current({}, NOW + 15_000).development.price_watch, undefined);
  assert.equal(desk.storyPriceWatch(candidate, NOW + 15_000), undefined);
});

test("the newest independent report keeps the shared asset opening ID without inheriting an old move", () => {
  const data = feed(), btc = data.ranking[1];
  const report = { ...btc.news[0], report_id: "new-filing", title: "Issuer submits revised Bitcoin fund filing",
    published_at: "2026-11-30T14:59:30Z", scored_at: AT, model: "TEST_ONLY", request_hash: "test" };
  data.news_discoveries = [{ ...btc, report, known_at: AT, priority: 40 }];
  const built = openings.buildOpeningFeed(data, marketBody(), NOW);
  const id = "asset:" + btc.beat_id;
  assert.equal(built.allCandidates.filter(c => c.id === id).length, 1);
  const opening = openings.openingCandidateById(built, id);
  assert.equal(opening.evidence[0].report_id, "new-filing");
  assert.equal(opening.evidence[0].attention, null);
  assert.equal(opening.change, null);
  assert.equal(desk.evidenceTiming(opening, data, NOW), null);
});

test("Discover includes a new Jev headline without a measured move above older market-linked coverage", () => {
  const data = feed(), btc = data.ranking[1];
  btc.news[0].published_at = "2026-11-30T12:15:00Z";
  const crypto = { ...btc, beat_id: "b_aaaaaaaaaaaa", ticker: "AVAX", label: "Avalanche" };
  const report = { ...btc.news[0], report_id: "filing", title: "Avalanche foundation files for regulatory approval",
    published_at: "2026-11-30T14:57:00Z", scored_at: AT, model: "TEST_ONLY", request_hash: "test" };
  data.news_discoveries = [{ ...crypto, report, known_at: AT, priority: 40 }];
  const built = openings.buildOpeningFeed(data,marketBody(),NOW);
  const { stories, links } = desk.storyIndex(built.allCandidates,NOW);
  const lead = openings.openingCandidateById(built,"asset:"+crypto.beat_id);
  assert.ok(links.has("asset:"+btc.beat_id));
  assert.equal(stories[0].id,lead.id);
  assert.equal(lead.title,report.title);
  assert.equal(lead.change,null);
  assert.equal(lead.evidence[0].attention,null);
  assert.equal(desk.storyIndex(built.allCandidates,NOW+3600_000).stories[0].subject,"BTC");
  data.news_discoveries[0].report.title = "AVAX jumps 4% in a day";
  assert.equal(desk.storyIndex(openings.buildOpeningFeed(data,marketBody(),NOW).allCandidates,NOW).stories[0].subject,"BTC");
});

test("Discover groups strikes by report, checks the named asset and keeps recaps out of Developing", () => {
  const rows = openings.buildOpeningFeed(feed(), marketBody(), NOW).allCandidates;
  const btc = rows.find(row=>row.kind === "crypto");
  const poly = rows.find(row=>row.kind === "polymarket");
  const wrongAsset = { ...btc, id:"usdt", subject:"USDT", subjectName:"Tether" };
  const duplicate = { ...btc, id:"copy", evidence:[{...btc.evidence[0], report_id:"same-headline"}] };
  const offTopic = { ...poly, id:"other", title:"Will federal funding change?" };
  const { stories, links } = desk.storyIndex([poly, offTopic, ...rows, duplicate, wrongAsset]);
  assert.equal(stories.length,2);
  assert.equal(stories[0].id, btc.id);
  assert.deepEqual(links.get(btc.id).map(r=>r.kind).sort(), ["hyperliquid","polymarket"]);
  assert.ok(!links.has(wrongAsset.id));
  const breaking = {...btc,development:{phase:"developing"}};
  assert.ok(desk.isDeveloping(breaking));
  for (const title of ["Bitcoin rises 3.3% after a big week", "Bitcoin tops $47k in 6% jump", "Weekly roundup"]) {
    assert.equal(desk.isDeveloping({...breaking, evidence:[{ ...btc.evidence[0], title }]}), false);
  }
  assert.equal(desk.isDeveloping({...breaking, development:{phase:"moving"}}),false);
});

test("reported market moves are aligned with the actual publication and expire independently", () => {
  const data = feed();
  const btc = openings.buildOpeningFeed(data, marketBody(), NOW).allCandidates.find(row=>row.kind==="crypto");
  const source = data.ranking[1], story = btc.evidence[0];
  const check = () => desk.evidenceTiming(btc, data, NOW);
  assert.equal(check().phase,"overlap");
  story.published_at = source.news[0].published_at = "2026-11-30T15:00:02Z";
  assert.equal(check().phase,"before");
  story.published_at = source.news[0].published_at = "2026-11-30T14:54:50Z";
  assert.equal(check().phase,"after");
  assert.equal(check().minutes,5);
  assert.equal(desk.evidenceTiming({...btc,change:null},data,NOW),null);
  assert.equal(desk.evidenceTiming({...btc,subject:"ETH"},data,NOW),null);
  source.market.expires_at = AT;
  assert.equal(check(),null);
});

test("strike switches use the same observed mark as the perp and flag a spread larger than the odds change", () => {
  const h = hyper(), c = h.contracts[0];
  c.signals.near_threshold.distance_percent = 100 * (46020/46000-1);
  c.signals.odds_moved.to_observed_at = AT;
  const sample = (minutes,mark_price,open_interest)=>({observed_at:new Date(Date.parse(AT)-minutes*60000).toISOString(),mark_price,open_interest});
  const perp = {beat_id:c.beat_id,ticker:"BTC",open_interest_unit:"base_asset", ...sample(0,46020,99),
    mark_history:[sample(90,48000,95),sample(10,46100,95),sample(30,45900,100),sample(20,46200,98),sample(10,45990,94)]};
  h.perps = [perp];
  const read = () => desk.derivatives(h, NOW);
  const {positions:[position],nearby:[near]} = read();
  assert.equal(position.minutes,30);
  assert.equal(position.divergent,true);
  assert.ok(Math.abs(position.interest + 1) < 1e-8);
  assert.equal(near.samples.length,4);
  assert.equal(near.flips,3);
  assert.ok(near.insideSpread && near.thin);
  assert.equal(near.move.minutes,10);
  c.book_observed_at = "2026-11-30T15:00:01Z";
  assert.equal(read().nearby[0].move,null);
  c.quote.best_ask_cents = 1;
  assert.equal(read().nearby[0].spread,null);
  perp.beat_id = "different";
  assert.equal(read().nearby[0].samples.length,0);
  perp.open_interest_unit = "unknown";
  assert.deepEqual(read().positions,[]);
  assert.deepEqual(desk.derivatives(h,NOW+12*60000),{positions:[],nearby:[]});
  c.signals.near_threshold.distance_percent = -1;
  assert.equal(read().nearby.length,0);
});


test("perp comparisons use two marks for the exact reported coin, both after publication", () => {
  const snapshot = hyper();
  const btc = openings.buildOpeningFeed(feed(), marketBody(), NOW).allCandidates.find(row=>row.kind==="crypto");
  snapshot.perps = [{ ticker: "BTC", beat_id: snapshot.contracts[0].beat_id, open_interest_unit: "base_asset",
    observed_at: AT, mark_price: 101, open_interest: 99, mark_history: [
      {observed_at:"2026-11-30T14:57:00Z",mark_price:110,open_interest:90},
      {observed_at:"2026-11-30T14:59:00Z",mark_price:100,open_interest:100},
    ] }];
  const {positions} = desk.derivatives(snapshot, NOW);
  const recent = desk.reportPosition(btc, positions);
  assert.equal(recent.minutes,1);
  assert.ok(Math.abs(recent.price-1)<1e-8 && Math.abs(recent.interest+1)<1e-8);
  assert.equal(desk.reportPosition({...btc,id:"asset:other"}, positions),null);
  btc.evidence[0].published_at = "2026-11-30T14:59:59Z";
  assert.equal(desk.reportPosition(btc, positions),null);
});

const { marketReactions } = load(path.join(root, "lib/market-reactions.ts"));
const atMinutesAgo = n => new Date(Date.parse(AT)-n*60_000).toISOString();
function reactionFixture() {
  const snapshot = hyper(), contract = snapshot.contracts[0];
  const point = (minutes, mark_price, open_interest) => ({observed_at:atMinutesAgo(minutes), mark_price, open_interest});
  const perp = {beat_id:contract.beat_id, ticker:contract.ticker, open_interest_unit:"base_asset",
    ...point(0,46020,101), mark_history:[point(60,46100,90),point(20,45940,97),point(10,45900,100)]};
  snapshot.perps=[perp];
  contract.quote_history = [...perp.mark_history,perp].map((v,i)=>({
    observed_at:v.observed_at, mark_observed_at:v.observed_at, mark_price:v.mark_price, midpoint_cents:[49,51,55,60][i],
  }));
  Object.assign(contract.quote, {best_bid_cents:59,best_ask_cents:61,midpoint_cents:60});
  contract.signals.odds_moved=null;
  const rows=openings.buildOpeningFeed(feed(),marketBody(),NOW).allCandidates;
  const asset=rows.find(r=>r.kind==="crypto");
  const article=asset.evidence[0];
  const read=(now=NOW)=>marketReactions(desk.derivatives(snapshot,now).positions,snapshot,{},rows,now)[0];
  return {contract,perp,asset,article,read};
}

test("post-publication comparisons start with an actual pair and keep the article and contract distinct",()=>{
  const {article,read}=reactionFixture();
  article.published_at=atMinutesAgo(15);
  const r=read();
  assert.equal(r.tag,"After publication");
  assert.equal(r.news.since.from,Date.parse(atMinutesAgo(10)));
  assert.equal(r.news.since.points,5);
  assert.equal(r.minutes,10);
  assert.equal(r.quote.history.length,4);
  assert.equal(r.watchTarget.kind,"hyperliquid");
  assert.equal(r.news.item.url,article.url);
  article.published_at=atMinutesAgo(2);
  assert.equal(read().tag,"New report");
  assert.equal(read().news.since,null);
  article.published_at=atMinutesAgo(40);
  assert.equal(read().news.since,null);
});

test("spread and reversal readings use the same interval and suppress misleading direction",()=>{
  const {article,contract,read}=reactionFixture();
  article.published_at=atMinutesAgo(90);
  assert.equal(read().kind,"turn");
  assert.match(read().read,/above the previous 55¢/);
  contract.quote_history[2].midpoint_cents=65;
  assert.equal(read().kind,"split");
  assert.match(read().read,/below the previous 65¢/);
  Object.assign(contract.quote,{best_bid_cents:54,best_ask_cents:66});
  assert.equal(read().kind,"spread");
  assert.match(read().read,/inside the 54¢/);
});

test("crossed books, mismatched history and expired observations never generate a paired reaction",()=>{
  const {contract,perp,read}=reactionFixture();
  contract.quote_history[2].mark_price=1200;
  contract.quote_history[1].observed_at=atMinutesAgo(22);
  contract.quote_history[0].mark_observed_at=atMinutesAgo(59);
  assert.equal(read().quote.points,null);
  assert.equal(read().quote.history.length,1);
  contract.quote.best_bid_cents=62;
  assert.equal(read().quote,null);
  contract.quote.best_bid_cents=59;
  contract.beat_id="wrong";
  assert.equal(read().quote,null);
  contract.beat_id=perp.beat_id;
  assert.equal(read(Date.parse(AT)+12*60_000),undefined);
});

test("a related story needs current evidence and a matching asset, even when the ticker matches",()=>{
  const {article,asset,read}=reactionFixture();
  article.scores.relevance=.08;
  assert.equal(read().news,null);
  article.scores.relevance=.95;
  article.published_at=atMinutesAgo(-1);
  assert.equal(read().news,null);
  article.published_at=atMinutesAgo(7);
  asset.id="asset:wrong";
  assert.equal(read().news,null);
  asset.id="asset:b_06c91290de1c";
  asset.expiresAt=AT;
  assert.equal(read().news,null);
});

test("fresh accepted catalysts take precedence over a recap and retain a matched market on the same card",()=>{
  const {asset,article,read}=reactionFixture();
  const {pulseEntries}=load(path.join(root,"lib/market-reactions.ts"));
  article.title="Bitcoin ETF enters final review";
  asset.development={report_id:article.report_id,published_at:article.published_at,valid_until:atMinutesAgo(-30),priority:61,phase:"developing"};
  asset.evidence.unshift({...article,report_id:"recap",title:"Bitcoin jumps 5% in a day",published_at:atMinutesAgo(1)});
  const pulse=read();
  assert.equal(pulse.news.item.report_id,article.report_id);
  assert.equal(pulse.tag,"New report");
  const entries=pulseEntries([pulse],[asset],NOW);
  assert.equal(entries.length,1);
  assert.equal(entries[0].key,pulse.key);
  asset.evidence=[asset.evidence[0]];
  assert.notEqual(read().tag,"New report");
  assert.equal(pulseEntries([],[asset],NOW).length,0);
});

test("pulse uses only aligned, completed one-minute trades for its price line and leaves the mark and signal unchanged",()=>{
  const {perp,read}=reactionFixture();
  const before=read();
  const chart=load(path.join(root,"components/site/reaction-chart.tsx")).default;
  const render=()=>renderToStaticMarkup(React.createElement(chart,{r:read()}));
  assert.match(render(), /data-mode="bars"/);
  assert.doesNotMatch(render(), /<polyline|1m closes/);
  const start=Date.parse(AT)-60*60_000;
  const closes=Array.from({length:61},(_,i)=>46000+i);
  perp.minute_closes={start,closes};
  const line=render();
  assert.match(line,/data-mode="line"/);
  assert.match(line,/1m closes/);
  assert.match(line,/aria-valuemax="60"/);
  assert.match(line,/aria-valuetext="15:00 UTC.*46,060/);
  assert.equal(read().last.price,before.last.price);
  assert.equal(read().price,before.price);
  assert.equal(read().quote.points,before.quote.points);
  assert.equal(read().priority,before.priority);
  for (const bad of [{start:start+1,closes},{start:start-60_000,closes},{start,closes:closes.slice(1)},
    {start,closes:[...closes,46061]},{start,closes:closes.map((v,i)=>i===8?null:v)},{start,closes:[0,...closes.slice(1)]}]) {
    perp.minute_closes=bad;
    assert.match(render(), /data-mode="bars"/);
  }
});
