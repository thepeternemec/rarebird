import assert from "node:assert/strict";
import { test } from "node:test";
import { composeResearchAnswer, judgmentStrength, reasonAboutQuestion } from "./research-model.js";
import { ResearchAnswerSchema, type ResearchEvidence } from "@rarebird/contracts";
import { planAgent } from "./agent-plan.js";
import { generateIntelligence } from "./intelligence-model.js";
import { runIntelligence } from "./intelligence.js";

const now = Date.parse("2026-12-03T12:00:00.000Z");
const at = (minutesAgo: number) => new Date(now - minutesAgo * 60_000).toISOString();
const evidence = (over: Partial<ResearchEvidence> = {}): ResearchEvidence => ({
  id: "report:apple", beat_id: "b_apple", kind: "report",
  text: "Apple reports stronger iPhone demand", source: "Issuer", url: "https://example.com/a",
  observed_at: at(5), freshness: "fresh",
  judgments: { identity: .96, relevance: .9, novelty: .8, materiality: .7, favorable: null, adverse: null, model: "jev-1.14.0", scored_at: at(4) },
  ...over,
});
const input = (rows: ResearchEvidence[], over: Partial<{ intent: string; assets: unknown[] }> = {}) => ({
  question: "What matters for Apple?", intent: over.intent ?? "context", context: "fundamentals",
  assets: over.assets ?? [{ beat_id: "b_apple", label: "Apple", ticker: "AAPL" }], evidence: rows, limitations: [],
});

test("the answer is composed from Jev judgments and passes the grounding validator", () => {
  const answer = composeResearchAnswer(input([evidence()]), now);
  assert.ok(answer);
  assert.ok(ResearchAnswerSchema.safeParse(answer).success);
  assert.match(answer.answer, /freshest matched report on Apple/);
  assert.match(answer.answer, /strong match for Apple/);
  assert.match(answer.answer, /adding some detail to coverage already out/);
  assert.match(answer.answer, /may matter near term/);
  assert.match(answer.answer, /attributed reporting/);
  assert.equal(answer.reasoning[0]!.kind, "observation");
  assert.equal(answer.reasoning[0]!.claim, "Apple reports stronger iPhone demand");
  assert.ok(answer.reasoning.some(r => r.kind === "interpretation"));
});

test("high novelty and materiality read as a fresh, weighty development", () => {
  const strong = evidence({ judgments: { identity: .97, relevance: .95, novelty: .92, materiality: .9, favorable: null, adverse: null, model: "jev-1.14.0", scored_at: at(4) } });
  const answer = composeResearchAnswer(input([strong]), now)!;
  assert.match(answer.answer, /new information rather than a restatement/);
  assert.match(answer.answer, /could matter near term/);
});

test("the strongest judged report leads, not merely the newest", () => {
  const weak = evidence({ id: "report:weak", text: "Apple supplier note", observed_at: at(1), judgments: { identity: .8, relevance: .7, novelty: .2, materiality: .2, favorable: null, adverse: null, model: "jev-1.14.0", scored_at: at(1) } });
  const strong = evidence({ id: "report:strong", text: "Apple raises guidance", observed_at: at(30) });
  const answer = composeResearchAnswer(input([weak, strong]), now)!;
  assert.match(answer.answer, /Apple raises guidance/);
  assert.equal(answer.reasoning[0]!.evidence_ids[0], "report:strong");
});

test("unjudged, stale, future, or unquotable evidence never becomes an answer", () => {
  const noJudgment = evidence({ judgments: undefined });
  const weak = evidence({ judgments: { identity: .3, relevance: .2, novelty: .9, materiality: .9, favorable: null, adverse: null, model: "jev-1.14.0", scored_at: at(1) } });
  const stale = evidence({ freshness: "stale" as const });
  const future = evidence({ observed_at: new Date(now + 60_000).toISOString() });
  const link = evidence({ text: "Apple update https://example.com/a" });
  const angle = evidence({ text: "Apple <b>update</b>" });
  for (const row of [noJudgment, weak, stale, future, link, angle]) {
    assert.equal(composeResearchAnswer(input([row]), now), null, row.id);
  }
  assert.equal(judgmentStrength(noJudgment), 0);
});

test("strength is the product of the four Jev factors under the same floors", () => {
  const strong = judgmentStrength(evidence());
  assert.ok(Math.abs(strong - (.96 * .9 * .8 * .7)) < 1e-12);
  assert.equal(judgmentStrength(evidence({ judgments: { identity: .7, relevance: .9, novelty: .9, materiality: .9, favorable: null, adverse: null, model: null, scored_at: null } })), 0);
});

test("supporting reports and risk framing change the prose without inventing figures", () => {
  const second = evidence({ id: "report:second", text: "Apple supplier adds capacity", observed_at: at(20) });
  const answer = composeResearchAnswer(input([evidence(), second], { intent: "risk" }), now)!;
  assert.match(answer.answer, /One other report carries the same theme/);
  assert.equal(answer.unknowns.length, 2);
  // No digit is introduced anywhere outside the quoted headline.
  const generated = [answer.answer.replace("Apple reports stronger iPhone demand", ""), ...answer.reasoning.map(r => r.claim === "Apple reports stronger iPhone demand" ? "" : r.claim), ...answer.unknowns, ...answer.next_checks].join(" ");
  assert.doesNotMatch(generated, /\d/);
});

test("several supporting reports use the plural verb", () => {
  const rows = [evidence(), evidence({ id: "report:b", text: "Apple supplier adds capacity", observed_at: at(20) }), evidence({ id: "report:c", text: "Apple opens a repair programme", observed_at: at(40) })];
  const answer = composeResearchAnswer(input(rows), now)!;
  assert.match(answer.answer, /Other reports carry the same theme/);
});

test("no model call is made and no token is needed", async () => {
  let calls = 0;
  const request: typeof fetch = async () => { calls++; throw new Error("must not call a provider"); };
  const result = await reasonAboutQuestion(input([evidence()]), null, request);
  assert.ok(result);
  let reason = "";
  assert.equal(await reasonAboutQuestion(input([]), null, request, value => { reason = value; }), null);
  assert.equal(reason, "insufficient_evidence");
  assert.equal(calls, 0);
});

test("legacy generation stays retired", async () => {
  const request: typeof fetch = async () => { throw new Error("must not call another provider"); };
  assert.ok((await planAgent({ question: "Apple news", history: [] }, "fixture", request)).tools.includes("reporting"));
  await assert.rejects(generateIntelligence([], [], { label: "Apple", ticker: "AAPL" }, "fixture"), /legacy_model_retired/);
  assert.equal((await runIntelligence("fixture")).claimed, 0);
});
