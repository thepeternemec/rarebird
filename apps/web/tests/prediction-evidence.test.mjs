import assert from "node:assert/strict";
import test from "node:test";
import { readFileSync } from "node:fs";
import ts from "typescript";

const source = readFileSync(new URL("../lib/prediction-evidence.ts", import.meta.url), "utf8");
const js = ts.transpileModule(source, { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 } }).outputText;
const module = { exports: {} };
new Function("module", "exports", js)(module, module.exports);
const { collectedPredictionEvidence, predictionCandidates } = module.exports;
const now = Date.parse("2026-12-17T12:00:00Z"), hour = 3_600_000;
const iso = delta => new Date(now + delta).toISOString();
const report = (extra = {}) => ({ report_id: "r_test", title: "TEST ONLY: treasury sale", url: "https://example.com/test", source: "TEST wire",
  published_at: iso(-hour), identity: .9, relevance: .65, novelty: 0, materiality: .4, ...extra });
const assessment = (extra = {}) => ({ beat_id: "b_btc", ticker: "BTC", label: "Bitcoin", asset: "crypto", attention_score: 73,
  finding: "news_only", what_changed: "TEST change", why_now: "TEST timing", evaluated_at: iso(-1000), expires_at: iso(hour),
  jev: { model: "ASSESSMENT-NOT-REPORT", request_hash: "ASSESSMENT-HASH" }, news: [report()], ...extra });
const feed = (extra = {}) => ({ status: "ready", valid_until: iso(hour), ranking: [assessment()], ...extra });
const market = (extra = {}) => ({ id: "m_test", question: "Will BTC trade above $100,000?", description: null, slug: "test", category: null,
  end_date: null, resolution_source: null, volume_24h: null, liquidity: null, best_bid: null, best_ask: null, price_change_1d: null, outcomes: [], ...extra });
const evidence = (extra = {}) => ({ ...collectedPredictionEvidence(feed(), now)[0], ...extra });

test("same collected feed retains exact asset/report scores and optional provenance without invented report model", () => {
  const original = feed(), before = structuredClone(original);
  const [row] = collectedPredictionEvidence(original, now);
  assert.deepEqual(row.scores, { identity: .9, relevance: .65, novelty: 0, materiality: .4 });
  assert.equal(row.model, null); assert.equal(row.request_hash, null); assert.equal(row.scored_at, null);
  assert.equal(row.attention.score, 73); assert.equal(row.expires_at, iso(hour));
  assert.deepEqual(original, before);
  original.ranking[0].news[0] = report({ model: "REPORT-MODEL", request_hash: "REPORT-HASH", scored_at: iso(-500) });
  const [saved] = collectedPredictionEvidence(original, now);
  assert.equal(saved.model, "REPORT-MODEL"); assert.equal(saved.request_hash, "REPORT-HASH"); assert.equal(saved.scored_at, iso(-500));
});

test("read-time expiry rejects feed, assessment and publication boundaries, invalid times and future publications", () => {
  assert.deepEqual(collectedPredictionEvidence(null, now), []);
  assert.deepEqual(collectedPredictionEvidence(feed(), NaN), []);
  for (const valid_until of [iso(0), iso(-1), "invalid"]) assert.deepEqual(collectedPredictionEvidence(feed({ valid_until }), now), []);
  for (const expires_at of [iso(0), iso(-1), "invalid"]) assert.deepEqual(collectedPredictionEvidence(feed({ ranking: [assessment({ expires_at })] }), now), []);
  for (const published_at of [iso(-12 * hour), iso(-12 * hour - 1), iso(1), "invalid"]) {
    assert.deepEqual(collectedPredictionEvidence(feed({ ranking: [assessment({ news: [report({ published_at })] })] }), now), []);
  }
  for (const expires_at of [iso(0), iso(-1), "invalid"]) {
    assert.deepEqual(collectedPredictionEvidence(feed({ ranking: [assessment({ news: [report({ expires_at })] })] }), now), []);
  }
  const almost = collectedPredictionEvidence(feed({ ranking: [assessment({ news: [report({ published_at: iso(-12 * hour + 1) })] })] }), now);
  assert.equal(almost.length, 1); assert.equal(almost[0].expires_at, iso(1));
  assert.equal(collectedPredictionEvidence(feed({ ranking: [assessment({ news: [report({ published_at: iso(0) })] })] }), now).length, 1);
});

test("all acceptance thresholds are inclusive and missing, out-of-range or nonfinite judgments are withheld", () => {
  assert.equal(collectedPredictionEvidence(feed(), now).length, 1);
  for (const [field, values] of Object.entries({ identity: [.89999, undefined, NaN, Infinity, 1.1], relevance: [.64999, undefined], materiality: [.39999, undefined], novelty: [undefined, -1] })) {
    for (const value of values) assert.deepEqual(collectedPredictionEvidence(feed({ ranking: [assessment({ news: [report({ [field]: value })] })] }), now), [], `${field}: ${value}`);
  }
});

test("known equity aliases connect Google questions to Alphabet evidence without generic technology matches", () => {
  const google = evidence({ beat_id: "b_google", ticker: "GOOGL", label: "Alphabet Inc.", asset: "equity" });
  assert.equal(predictionCandidates(market({ question: "Will Google launch a new model?" }), [google]).length, 1);
  assert.equal(predictionCandidates(market({ question: "Will technology stocks rise?" }), [google]).length, 0);
  assert.deepEqual(collectedPredictionEvidence(feed({ ranking: [assessment({ evaluated_at: iso(1) })] }), now), []);
  assert.deepEqual(collectedPredictionEvidence(feed({ ranking: [assessment({ news: [report({ url: "javascript:alert(1)" })] })] }), now), []);
});

test("discoveries share retention/gates and preserve their report provenance without a fabricated attention score", () => {
  const discovery = { beat_id: "b_eth", ticker: "ETH", label: "Ethereum", asset: "crypto", expires_at: iso(500), priority: 95,
    report: report({ model: "discovery-model", request_hash: "discovery-hash", scored_at: iso(-200) }) };
  const data = feed({ news_discoveries: [discovery] });
  const rows = collectedPredictionEvidence(data, now);
  assert.equal(rows[0].beat_id, "b_eth"); assert.equal(rows[0].attention, null); assert.equal(rows[0].model, "discovery-model");
  assert.equal(rows[0].priority, 95); assert.equal(rows[0].expires_at, iso(500));
  assert.equal(collectedPredictionEvidence(data, now + 500).length, 1);
  discovery.report.identity = .89;
  assert.equal(collectedPredictionEvidence(data, now).length, 1);
});

test("dedup is exact beat/report identity, latest judgment wins and equal copies keep real assessment context", () => {
  const base = assessment({ news: [report({ scored_at: iso(-500) }), report({ report_id: "r_other" })] });
  const copy = { beat_id: base.beat_id, ticker: base.ticker, label: base.label, asset: base.asset, expires_at: iso(hour), priority: 95,
    report: report({ scored_at: iso(-500) }) };
  const data = feed({ ranking: [base, assessment({ beat_id: "b_other" })], news_discoveries: [copy] });
  let rows = collectedPredictionEvidence(data, now);
  assert.equal(rows.length, 3); assert.ok(rows.find(r => r.beat_id === "b_btc" && r.report_id === "r_test").attention);
  copy.report = report({ scored_at: iso(-100), identity: .1 });
  rows = collectedPredictionEvidence(data, now);
  assert.equal(rows.length, 2); assert.ok(!rows.some(r => r.beat_id === "b_btc" && r.report_id === "r_test"));
});

test("BTC/Bitcoin aliases use accepted asset identity, including short ticker names and rules text", () => {
  const btc = evidence();
  assert.deepEqual(predictionCandidates(market(), [btc]), [btc]);
  assert.deepEqual(predictionCandidates(market({ question: "Will Bitcoin hit the target?" }), [btc]), [btc]);
  assert.deepEqual(predictionCandidates(market({ question: "Will the target be reached?", description: "Resolves Yes if XBT trades above the threshold." }), [btc]), [btc]);
  assert.deepEqual(predictionCandidates(market({ question: "Will Bitcoin Cash hit its target?" }), [btc]), []);
  assert.deepEqual(predictionCandidates(market({ question: "Will Wrapped Bitcoin hit its target?" }), [btc]), []);
  assert.deepEqual(predictionCandidates(market({ question: "Whether the target holds" }), [evidence({ ticker: "ETH", label: "Ethereum" })]), []);
});

test("generic overlap, unrelated headlines, URL hosts and substring tickers never create candidates", () => {
  const rows = [evidence({ title: "Will market price rates rise this year?" }), evidence({ beat_id: "b_generic", ticker: "PRICE", label: "Global Market Holdings", asset: "equity" })];
  assert.deepEqual(predictionCandidates(market({ question: "Will market price rates rise this year?", resolution_source: "https://bitcoin.example.com" }), rows), []);
  assert.deepEqual(predictionCandidates(market({ question: "Will Bitcoincash rise?" }), rows), []);
  const chainlink = evidence({ ticker: "LINK", label: "Chainlink" });
  assert.deepEqual(predictionCandidates(market({ question: "Will rates rise?", description: "See the resolution link below." }), [chainlink]), []);
  assert.deepEqual(predictionCandidates(market({ question: "Will LINK hit the target?" }), [chainlink]), [chainlink]);
  assert.deepEqual(predictionCandidates(market({ question: "Will Apple beat its earnings target?" }), [evidence({ asset: "equity", ticker: "AAPL", label: "Apple Inc." })]).length, 1);
});

test("common words in questions and rules do not match unlisted tickers without a symbol or company name", () => {
  const keys = evidence({ asset: "equity", ticker: "KEYS", label: "Keysight Technologies" });
  const unrelated = market({ question: "Will the office open?", description: "The tenant must receive the keys before Friday." });
  assert.deepEqual(predictionCandidates(unrelated, [keys]), []);
  assert.deepEqual(predictionCandidates({ ...unrelated, description: "See https://example.com/KEYS/Bitcoin" }, [keys, evidence()]), []);
  assert.deepEqual(predictionCandidates(market({ question: "How many Keys will the tenant receive?" }), [keys]), []);
  assert.deepEqual(predictionCandidates(market({ question: "Will the project earn a grant?" }), [evidence({ ticker: "EARN", label: "EARN" })]), []);
  for (const subject of ["Keysight", "Keysight Technologies", "KEYS", "$keys"]) {
    assert.deepEqual(predictionCandidates(market({ question: `Will ${subject} beat expectations?` }), [keys]), [keys]);
  }
});

test("bounded retrieval prioritizes source attention, not title word counts or a fabricated prediction score", () => {
  const rows = Array.from({ length: 9 }, (_, i) => evidence({ report_id: `r_${i}`, attention: { ...evidence().attention, score: i }, priority: undefined }));
  const before = structuredClone(rows);
  const candidates = predictionCandidates(market(), rows);
  assert.equal(candidates.length, 6); assert.deepEqual(candidates.map(row => row.report_id), ["r_8", "r_7", "r_6", "r_5", "r_4", "r_3"]);
  assert.deepEqual(rows, before); assert.equal(candidates[0], rows[8]);
  assert.equal(predictionCandidates(market(), [rows[0], rows[0]]).length, 1);
  const discovery = evidence({ report_id: "r_discovery", attention: null, priority: 99 });
  assert.equal(predictionCandidates(market(), [...rows, discovery])[0], discovery);
});

test("incidental companies in settlement footnotes do not create news matches", () => {
  const nvda = evidence({ticker:"NVDA",label:"Nvidia",asset:"equity"});
  const question = "Will Runway default before 2028?";
  const description = "Resolves Yes if Runway has a credit event.\n\nNote: The markets for Microsoft, Meta and NVIDIA have separate rules.";
  assert.deepEqual(predictionCandidates(market({ question, description }), [nvda]), []);
  assert.deepEqual(predictionCandidates(market({ question:"Will NVIDIA default?", description }), [nvda]), [nvda]);
});
