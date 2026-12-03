import assert from "node:assert/strict";
import { test } from "node:test";
import { SEED_BEATS, type AttentionAssessment, type AttentionAssessmentFeedResponse } from "@rarebird/contracts";
import { asksAboutAttention, asksForAssetAssessment, questionAssessments } from "./research-attention.js";
import { researchQuestion } from "./research.js";

const apple = SEED_BEATS.find(asset => asset.ticker === "AAPL")!;
function fixture(now = Date.now()): AttentionAssessmentFeedResponse {
  const at = new Date(now - 1000).toISOString(), expiry = new Date(now + 60000).toISOString();
  const assessment: AttentionAssessment = { policy: "combined-asset-attention", version: "1", id: "assessment_fixture", beat_id: apple.beat_id, ticker: "AAPL", label: "Apple", asset: "equity", attention_score: 70, score_kind: "heuristic_attention_not_probability", what_changed: "An attributed demand update was recorded.", why_now: "Fresh accepted reporting warrants checking the issuer update.", invalidation: "A corrected issuer report would change the assessment.", finding: "news_only", created_at: at, evaluated_at: at, expires_at: expiry, input_hash: "fixture_input", market: null, news_coverage: "bounded reporting", news: [{ report_id: "report_fixture", title: "Apple reports a demand update", url: "https://example.test/report", source: "Fixture publisher", published_at: at, known_at: at, identity: .99, relevance: .9, novelty: .8, materiality: .8, cluster_reports: 1 }], jev: { model: "fixture_jev", request_hash: "fixture_request", request_id: null, scores: { meaningful: .9, current_attention: .8, news_significance: .8, market_support: null, contradiction: .1 } }, limitations: ["Market observations are unavailable."] };
  return { status: "partial", generated_at: at, valid_until: expiry, policy: "combined-asset-attention", version: "1", ranking: [assessment], coverage: { candidate_assets: 2, evaluated_assets: 1, market_assets: 0, news_assets: 1, excluded_assets: 0, truncated: false, worker_status: "partial", worker_last_success_at: at }, limitations: ["Bounded partial coverage."] };
}
test("attention intent is narrow and does not replace price, risk, historical or comparison questions", () => {
  for (const q of ["What newly deserves attention?", "Why was Apple flagged?", "What should I investigate now?", "Why is Apple on your radar?", "What would invalidate the NVIDIA assessment?"]) assert.equal(asksAboutAttention(q), true, q);
  for (const q of ["What is Apple's price?", "Compare Apple and NVIDIA risks", "What happened to Apple last year?", "Explain Apple's dividend tax treatment"]) assert.equal(asksForAssetAssessment(q), false, q);
  for (const q of ["What is happening with Apple?", "Why is Apple moving?", "What changed with Apple?"]) assert.equal(asksForAssetAssessment(q), true, q);
});
test("question selection preserves exact ID and rejects expired or future assessments", async () => {
  const now = Date.now(), calls: unknown[] = [], feed = fixture(now);
  const read = async (raw: unknown) => { calls.push(raw); return feed; };
  assert.equal((await questionAssessments("What changed?", [apple], read, now)).assessments[0]?.id, "assessment_fixture");
  assert.deepEqual(calls[0], { beat_id: apple.beat_id, limit: 1 });
  feed.ranking[0]!.expires_at = new Date(now).toISOString();
  assert.equal((await questionAssessments("What changed?", [apple], read, now)).assessments.length, 0);
  feed.ranking[0]!.expires_at = new Date(now + 60000).toISOString(); feed.ranking[0]!.evaluated_at = new Date(now + 1).toISOString();
  assert.equal((await questionAssessments("What changed?", [apple], read, now)).assessments.length, 0);
});
test("ASK broad attention and exact-asset context reuse the feed assessment and original evidence without gathering or inference", async () => {
  for (const question of ["What newly deserves attention?", "Why was Apple flagged?", "What is happening with Apple?"]) {
    const feed = fixture(); let reads = 0;
    const result = await researchQuestion({ question }, null, async () => { throw new Error("must not gather pilot intelligence"); }, { assessmentRead: async () => { reads++; return feed; } });
    assert.equal(reads, 1); assert.equal(result.status, "partial"); assert.equal(result.attention_assessments?.[0]?.id, feed.ranking[0]!.id);
    assert.ok(result.answer?.answer.includes(feed.ranking[0]!.why_now));
    assert.ok(result.answer?.next_checks[0]?.includes(feed.ranking[0]!.invalidation));
    assert.equal(result.evidence[0]?.url, feed.ranking[0]!.news[0]!.url);
    assert.equal(result.evidence[0]?.source, feed.ranking[0]!.news[0]!.source);
    assert.equal(result.attention_assessments?.[0]?.jev.scores.market_support, null);
  }
});
test("broad attention overrides ambient selection while invalidation answers stay exact", async () => {
  const feed = fixture(), calls: unknown[] = [];
  const result = await researchQuestion({ question: "What newly deserves attention?", beat_ids: [apple.beat_id] }, null, undefined, { assessmentRead: async raw => { calls.push(raw); return feed; } });
  assert.deepEqual(calls, [{ limit: 5 }]);
  assert.equal(result.attention_assessments?.[0]?.id, feed.ranking[0]!.id);
  const invalidation = await researchQuestion({ question: "What would invalidate the Apple assessment?" }, null, undefined, { assessmentRead: async () => feed });
  assert.ok(invalidation.answer?.answer.includes(feed.ranking[0]!.invalidation));
});

test("ambiguous identities do not read assessments and empty attention does not claim a quiet market", async () => {
  let reads = 0; const read = async () => { reads++; return fixture(); };
  const ambiguous = await researchQuestion({ question: "Why was SUI flagged?" }, null, undefined, { assessmentRead: read });
  assert.equal(ambiguous.status, "needs_clarification"); assert.equal(reads, 0);
  const feed = fixture(); feed.ranking = [];
  const empty = await researchQuestion({ question: "What newly deserves attention?" }, null, undefined, { assessmentRead: async () => feed });
  assert.equal(empty.answer, null); assert.match(empty.message!, /does not mean nothing happened/);
});
