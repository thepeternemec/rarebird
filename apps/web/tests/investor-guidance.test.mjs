import assert from "node:assert/strict";
import test from "node:test";
import { readFileSync } from "node:fs";
import ts from "typescript";

const source = readFileSync(new URL("../lib/investor-guidance.ts", import.meta.url), "utf8");
const js = ts.transpileModule(source, { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 } }).outputText;
const module = { exports: {} };
new Function("module", "exports", "require", js)(module, module.exports, name => { throw new Error(`Unexpected runtime import: ${name}`); });
const { assetGuidance, hyperliquidGuidance, polymarketGuidance } = module.exports;
const now = Date.parse("2026-11-30T15:00:00Z"), future = "2026-11-30T15:01:00.000Z";
const report = (id = "r1") => ({ report_id: id, title: "TEST ONLY demand update", url: "https://example.com/report", source: "TEST ONLY publisher",
  published_at: "2026-11-30T14:58:00.000Z", known_at: "2026-11-30T14:59:00.000Z", identity: .98, relevance: .95, novelty: .8, materiality: .9, cluster_reports: 1 });
const assessment = (extra = {}) => ({ id: "TEST_ONLY_assessment", beat_id: "b_06c91290de1c", ticker: "BTC", label: "Bitcoin", asset: "crypto",
  attention_score: 72.5, score_kind: "heuristic_attention_not_probability", finding: "news_supported_move",
  what_changed: "TEST ONLY measured move with reported demand update.", why_now: "TEST ONLY fresh evidence warrants investigation.",
  invalidation: "TEST ONLY a reversal would change this assessment.", created_at: "2026-11-30T15:00:00.000Z", evaluated_at: "2026-11-30T15:00:00.000Z", expires_at: future,
  market: { id: "m", observed_at: "2026-11-30T15:00:00.000Z", window_start: "2026-11-30T14:55:00.000Z", window_end: "2026-11-30T15:00:00.000Z",
    known_at: "2026-11-30T15:00:00.000Z", expires_at: future, direction: "up", return_percent: 1.5, unusual: true },
  news: [report()], ...extra });

test("stock and crypto findings become one plain-language read with strengths and next checks", () => {
  for (const [finding, verdict, tone, quality] of [
    ["news_supported_move", "Constructive", "constructive", "developing"],
    ["news_without_response", "Awaiting repricing", "watch", "developing"],
    ["unexplained_move", "Unexplained move", "cautious", "developing"],
    ["conflicting_evidence", "Evidence conflicts", "unclear", "developing"],
    ["news_only", "Headline to verify", "watch", "developing"],
    ["market_watch", "Market-only move", "cautious", "developing"],
  ]) {
    const read = assetGuidance(assessment({ finding }), now);
    assert.equal(read.verdict, verdict); assert.equal(read.tone, tone); assert.equal(read.quality, quality);
    assert.equal(read.subject, "BTC"); assert.ok(read.headline.length > 10); assert.ok(read.why.length > 10);
    assert.ok(read.nextCheck.length > 10); assert.ok(read.risk.length > 10); assert.ok(read.method.includes("not"));
  }
  const down = assetGuidance(assessment({ market: { ...assessment().market, direction: "down" }, news: [report(), report("r2")] }), now);
  assert.equal(down.verdict, "Defensive"); assert.equal(down.quality, "clear");
  assert.match(down.evidenceNote, /2 accepted reports/);
});

test("asset guidance hides invalid, expired and future assessments and never substitutes a price-only story", () => {
  for (const row of [null, assessment({ expires_at: "2026-11-30T14:59:59.000Z" }), assessment({ evaluated_at: "2026-11-30T15:00:01.000Z" }), assessment({ evaluated_at: "invalid" })])
    assert.equal(assetGuidance(row, now), null);
  const read = assetGuidance(assessment({ finding: "news_only", news: [report()], market: null }), now);
  assert.equal(read.verdict, "Headline to verify");
  assert.match(read.evidenceNote, /no measured move/);
});

function contract(extra = {}) {
  const quote = { midpoint_cents: 48.9, best_bid_cents: 45.2, best_ask_cents: 52.6, spread_cents: 7.4, best_bid_shares: 100, best_ask_shares: 40,
    offered_shares: 116, thin_book: { active: false, spread_above_3_cents: false, offered_below_100_shares: false },
    fill_estimate: { requested_shares: 100, filled_shares: 100, complete: true, total_cost_usdc: 53.694, average_price_cents: 53.694 } };
  return { ticker: "BTC", side_label: "Yes", quote,
    signals: { near_threshold: { active: true, distance_percent: -.8, reference_price: 46020 },
      odds_moved: { change_pp: -1.2, elapsed_seconds: 600 }, underlying_move: { change_percent: .61, elapsed_seconds: 600, aligned: true },
      worth_reviewing: { active: false, suppressed_by_thin_book: false } }, ...extra };
}

test("Hyperliquid guidance prioritises missing data, thin liquidity and the deterministic review screen", () => {
  const base = contract();
  assert.equal(hyperliquidGuidance(contract({ quote: null })).verdict, "No read yet");
  assert.equal(hyperliquidGuidance(contract({ signals: { ...base.signals, odds_moved: null } })).verdict, "Still forming");
  const thin = contract({ quote: { ...base.quote, thin_book: { active: true, spread_above_3_cents: true, offered_below_100_shares: false } } });
  assert.equal(hyperliquidGuidance(thin).verdict, "Wait for liquidity");
  const suppressed = contract({ quote: thin.quote, signals: { ...base.signals, worth_reviewing: { active: false, suppressed_by_thin_book: true } } });
  assert.equal(hyperliquidGuidance(suppressed).verdict, "Setup blocked by liquidity");
  const good = contract({ quote: { ...base.quote, thin_book: { active: false, spread_above_3_cents: false, offered_below_100_shares: false } },
    signals: { ...base.signals, worth_reviewing: { active: true, suppressed_by_thin_book: false } } });
  assert.equal(hyperliquidGuidance(good).verdict, "Worth investigating"); assert.equal(hyperliquidGuidance(good).quality, "clear");
  assert.equal(hyperliquidGuidance(contract()).verdict, "Watch the threshold");
  assert.equal(hyperliquidGuidance(contract({ signals: { ...base.signals, near_threshold: { active: false, distance_percent: 5, reference_price: 40000 }, odds_moved: { change_pp: 3, elapsed_seconds: 600 } } })).verdict, "Crowd is repricing");
  assert.equal(hyperliquidGuidance(contract({ signals: { ...base.signals, near_threshold: { active: false, distance_percent: 5, reference_price: 40000 }, odds_moved: { change_pp: .2, elapsed_seconds: 600 } } })).verdict, "No clear setup");
});

const polymarket = { id: "p1", question: "Will BTC trade above $100,000?", description: null, slug: "p1", category: null, end_date: future,
  resolution_source: null, volume_24h: null, liquidity: null, best_bid: null, best_ask: null, price_change_1d: null,
  outcomes: [{ name: "Yes", price: .62 }, { name: "No", price: .38 }] };
const story = { report_id: "r1", ticker: "BTC", label: "Bitcoin", title: "TEST ONLY demand update" };

test("prediction guidance separates the market price, topic matches and actual resolution-fit judgments", () => {
  const none = polymarketGuidance(polymarket, 0, []);
  assert.equal(none.verdict, "Price-only read"); assert.match(none.evidenceNote, /62\.0¢/); assert.equal(none.quality, "thin");
  assert.match(none.method, /not a Rarebird probability/);
  const topic = polymarketGuidance(polymarket, 0, [story]);
  assert.equal(topic.verdict, "Evidence to verify"); assert.equal(topic.quality, "unverified"); assert.match(topic.why, /underlying asset/);
  const rejected = polymarketGuidance(polymarket, 1, [story], { summary: "TEST ONLY no rule match", linkedCount: 0 });
  assert.equal(rejected.verdict, "No resolution fit"); assert.match(rejected.why, /no rule match/); assert.match(rejected.evidenceNote, /38\.0¢/);
  const linked = polymarketGuidance(polymarket, 0, [story], { summary: "TEST ONLY linked to the deadline", linkedCount: 2 });
  assert.equal(linked.verdict, "Evidence to weigh"); assert.equal(linked.quality, "developing"); assert.match(linked.headline, /2 reports linked/);
});
