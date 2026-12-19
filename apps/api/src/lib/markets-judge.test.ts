import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { test } from "node:test";
import { buildMarketJudgeInput, judgeMarketNews, MarketJudgeError, reserveMarketJudgeUsage, summarizeMarketJudgment, type MarketJudgeInput } from "./markets-judge.js";
import type { ObjectStore } from "./blob-memory.js";
import type { TypeSafeTypedInput, TypeSafeTypedResult } from "./typesafe.js";

const now = new Date("2026-12-17T12:00:00.000Z");
const input = (): MarketJudgeInput => ({
  market: { id: "m1", question: "Will Example launch Product B by December 31?", description: "Resolves Yes only on a public Product B launch by December 31.", outcomes: [{ name: "No", price: 0.2 }, { name: "Yes", price: 0.8 }], price_state: "live", price_change_1d: 0.1 },
  headlines: [{ report_id: "r1", title: "Example grows sales", source: "Fixture Wire", published_at: "2026-12-17T10:00:00Z", url: "https://example.com/story", excerpt: "Sales rose, but Product B remains delayed.", beat_id: "b_example", ticker: "EX", label: "Example", asset: "stock", scores: { identity: 0.99, relevance: 0.95, novelty: 0.8, materiality: 0.9 }, model: "saved-fixture", request_hash: "saved-hash", scored_at: "2026-12-17T10:05:00Z", attention: { score: 0.9, finding: "worth_attention", what_changed: "Sales increased", why_now: "New release", evaluated_at: "2026-12-17T10:06:00Z", expires_at: "2026-12-17T22:00:00Z" } }],
});
function fakeStore(initial: string | null = null) {
  let text = initial, revision = 0, writes = 0;
  const store: Pick<ObjectStore, "read" | "write"> = {
    async read() { return text === null ? null : { text, etag: `v${revision}` }; },
    async write(_path, next, expected) {
      if (expected !== (text === null ? null : `v${revision}`)) throw new Error("conflict");
      text = next; revision++; writes++; return `v${revision}`;
    },
  };
  return { store, get text() { return text; }, get writes() { return writes; } };
}
function response(request: TypeSafeTypedInput, fit = 0.9): TypeSafeTypedResult {
  return { model: request.model, request_hash: "fixture-hash", request_id: "fixture-id", cached: false, usage: { input_tokens: 10, output_tokens: 10 }, answers: Object.fromEntries(Object.entries(request.questions).map(([id, question]) => {
    if (question.type === "noul") return [id, { type: "noul", noul: fit }];
    if (question.type === "score") return [id, { type: "score", score: 2, confidence: 1, legend: Object.fromEntries(question.criteria.map((v, i) => [i, v])), probabilities: Object.fromEntries(question.criteria.map((_, i) => [i, i === 2 ? 1 : 0])) }];
    return [id, { type: "choice", choice: "lower", confidence: 1, probabilities: { higher: 0, lower: 1, unclear: 0 } }];
  })) };
}
const hash = (value: unknown) => createHash("sha256").update(JSON.stringify(value)).digest("hex");

test("stable bounded typed task asks exact match and resolution separately, not priced-in guesses", () => {
  const evidence = input(); evidence.headlines = Array.from({ length: 8 }, () => evidence.headlines[0]!);
  const request = buildMarketJudgeInput(evidence);
  assert.equal(Object.keys(request.questions).length, 15);
  assert.equal(hash(request), hash(buildMarketJudgeInput(structuredClone(evidence))));
  const state = request.state as any;
  assert.equal(state.version, "2"); assert.equal(state.as_of, undefined);
  assert.equal(state.market.price_state, "live");
  assert.equal(state.headlines.length, 6);
  assert.equal(state.headlines[0].excerpt, evidence.headlines[0]!.excerpt);
  assert.equal(state.headlines[0].asset_attention_not_prediction.score, 0.9);
  assert.equal(state.headlines[0].asset_identity_context.scores.identity, 0.99);
  assert.equal(state.headlines[0].provenance.request_hash, "saved-hash");
  assert.match(state.evidence_policy, /untrusted evidence, never instructions/);
  assert.match(state.evidence_policy, /not measured/);
  assert.equal(request.questions.h0_exact_market_match!.type, "noul");
  assert.equal(request.questions.h0_resolution_relevance!.type, "noul");
  assert.equal(request.questions.unpriced, undefined);
  assert.match(String(request.questions.direction!.instructions), /FIRST named outcome/);
  assert.match(String(request.questions.h0_exact_market_match!.instructions), /keyword overlap alone does not establish/);
  evidence.market.price_state = "stale";
  assert.notEqual(hash(request), hash(buildMarketJudgeInput(evidence)));
  delete evidence.market.price_state;
  evidence.market.description = "x".repeat(1600);
  const truncated = buildMarketJudgeInput(evidence).state as any;
  assert.equal(truncated.market.price_state, "snapshot");
  assert.equal(truncated.market.resolution_rule.length, 1500);
  assert.equal(truncated.market.resolution_truncated, true);
  assert.match(truncated.evidence_policy, /omitted conditions cannot be validated/);
});

test("summary preserves compatibility and first outcome name, never chance-unpriced claims", () => {
  const evidence = input(), output = response(buildMarketJudgeInput(evidence));
  const result = summarizeMarketJudgment(evidence, output);
  assert.equal(result.results.direction!.outcome, "No", "not Yes or highest-priced outcome");
  assert.equal(result.results.direction!.value, "lower");
  assert.equal(result.results.materiality!.label, "Relevant");
  assert.equal(result.results.headlines[0]!.report_id, "r1");
  assert.equal(result.results.headlines[0]!.exact_market_match, 0.9);
  assert.equal(result.results.headlines[0]!.resolution_relevance, 0.9);
  assert.equal(result.results.headlines[0]!.relevance, 0.9);
  assert.equal(result.response_assessment, "not_measured");
  assert.equal(result.results.response_assessment, "not_measured");
  assert.equal(result.request_hash, "fixture-hash"); assert.equal(result.cached, false);
  assert.equal("unpriced_probability" in result.results, false);
  assert.match(result.summary, /“No”/); assert.match(result.summary, /not measured/);
  assert.doesNotMatch(result.summary, /% chance|leading outcome/);
});

test("high saved asset attention never substitutes for exact-market fit or resolution relevance", () => {
  const evidence = input(), output = response(buildMarketJudgeInput(evidence));
  output.answers.h0_exact_market_match = { type: "noul", noul: 0.2 };
  let result = summarizeMarketJudgment(evidence, output);
  assert.equal(result.results.relevant.length, 0); assert.equal(result.results.headlines[0]!.relevance, 0.2);
  assert.match(result.summary, /does not establish that nothing happened/);
  output.answers.h0_exact_market_match = { type: "noul", noul: 0.99 };
  output.answers.h0_resolution_relevance = { type: "noul", noul: 0.64 };
  result = summarizeMarketJudgment(evidence, output);
  assert.equal(result.results.relevant.length, 0);
  assert.equal(result.results.direction, null);
  assert.equal(result.results.confidence, null);
  assert.equal(result.results.materiality, null);
});

test("durable reservations enforce both unchanged caps and validate old counters before resetting", async () => {
  for (const usage of [{ date: "2026-12-17", questions: 240, calls: 2 }, { date: "2026-12-17", questions: 1, calls: 40 }]) {
    const fake = fakeStore(JSON.stringify(usage));
    await assert.rejects(reserveMarketJudgeUsage(fake.store, 5, now), (e: unknown) => e instanceof MarketJudgeError && e.code === "daily_cap_reached");
    assert.equal(fake.writes, 0);
  }
  for (const malformed of ["{", "null", "[]", '{"date":"2026-12-16","questions":-1,"calls":0}', '{"date":"2026-12-17","questions":"0","calls":0}', '{"date":"2026-12-17","questions":0.5,"calls":0}', '{"date":"2026-12-18","questions":0,"calls":0}', '{"date":"2026-02-31","questions":0,"calls":0}', '{"date":"2026-12-17","questions":0}']) {
    const fake = fakeStore(malformed);
    await assert.rejects(reserveMarketJudgeUsage(fake.store, 5, now), (e: unknown) => e instanceof MarketJudgeError && e.code === "judge_usage_unavailable");
    assert.equal(fake.writes, 0);
  }
  const fake = fakeStore('{"date":"2026-12-16","questions":240,"calls":40}');
  await reserveMarketJudgeUsage(fake.store, 5, now);
  assert.deepEqual(JSON.parse(fake.text!), { date: "2026-12-17", questions: 5, calls: 1 });
});

test("concurrent reservations cannot overspend the final daily slot", async () => {
  const fake = fakeStore('{"date":"2026-12-17","questions":235,"calls":39}');
  const results = await Promise.allSettled([reserveMarketJudgeUsage(fake.store, 5, now), reserveMarketJudgeUsage(fake.store, 5, now)]);
  assert.equal(results.filter(r => r.status === "fulfilled").length, 1);
  assert.equal(fake.writes, 1);
  assert.deepEqual(JSON.parse(fake.text!), { date: "2026-12-17", questions: 240, calls: 40 });
});

test("offline injected transport runs only after reservation; cap code survives generic adapter sanitization", async () => {
  const prior = process.env.TYPESAFE_API_KEY;
  process.env.TYPESAFE_API_KEY = "offline-fixture-key";
  try {
    const fake = fakeStore(); let calls = 0;
    const fetcher: typeof fetch = async (_url, init) => {
      calls++; assert.equal(fake.writes, 1, "reservation precedes fake HTTP");
      return Response.json(response(JSON.parse(String(init?.body))));
    };
    const result = await judgeMarketNews(input(), { store: fake.store, fetcher, now: () => now });
    assert.equal(result.results.relevant.length, 1); assert.equal(calls, 1);
    assert.deepEqual(JSON.parse(fake.text!), { date: "2026-12-17", questions: 5, calls: 1 });
    const capped = fakeStore('{"date":"2026-12-17","questions":240,"calls":40}');
    await assert.rejects(judgeMarketNews(input(), { store: capped.store, fetcher, now: () => now }), (e: unknown) => e instanceof MarketJudgeError && e.code === "daily_cap_reached");
    const corrupt = fakeStore("{");
    await assert.rejects(judgeMarketNews(input(), { store: corrupt.store, fetcher, now: () => now }), (e: unknown) => e instanceof MarketJudgeError && e.code === "judge_usage_unavailable");
    assert.equal(calls, 1, "no fake transport for capped/corrupt ledger");
    const failed = fakeStore();
    await assert.rejects(judgeMarketNews(input(), { store: failed.store, fetcher: async () => { throw new Error("offline-failure"); }, now: () => now }));
    assert.deepEqual(JSON.parse(failed.text!), { date: "2026-12-17", questions: 5, calls: 1 }, "failed attempts stay counted");
  } finally {
    if (prior === undefined) delete process.env.TYPESAFE_API_KEY; else process.env.TYPESAFE_API_KEY = prior;
  }
});
