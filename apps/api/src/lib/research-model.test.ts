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

test("the answer explains reported developments without scoring terminology or unsupported recency", () => {
  const answer = composeResearchAnswer(input([evidence()]), now)!;
  assert.ok(ResearchAnswerSchema.safeParse(answer).success);
  assert.match(answer.answer,/Apple reports stronger iPhone demand/);
  assert.match(answer.answer,/sales or profit expectations/);
  assert.doesNotMatch(answer.answer,/TypeSafe|strong match|probability|freshest|same theme/);
  assert.equal(answer.reasoning[0]!.claim,evidence().text);
});
test("a favorable or adverse judgment stays conditional and is not turned into a price forecast", () => {
  const row=evidence({text:"Apple announces a product update",judgments:{...evidence().judgments!,favorable:.92,adverse:.1}});
  assert.match(composeResearchAnswer(input([row]),now)!.answer,/could support the outlook if confirmed/);
  assert.doesNotMatch(composeResearchAnswer(input([row]),now)!.answer,/will rise|buy now/);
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

test("unrelated reporting is not described as corroborating a common theme",()=>{
 const rows=[evidence(),evidence({id:"other",text:"Apple opens a repair programme"})];
 const result=composeResearchAnswer(input(rows,{intent:"risk"}),now)!;
 assert.doesNotMatch(result.answer,/same theme|other reports/);assert.match(result.answer,/does not quantify the downside/);
});
test("comparison questions cover each requested asset and make missing coverage explicit",()=>{
 const bitcoin=evidence({id:"btc",beat_id:"b_bitcoin",text:"Bitcoin network adds an update"});
 const assets=[{beat_id:"b_apple",label:"Apple"},{beat_id:"b_bitcoin",label:"Bitcoin"}];
 const result=composeResearchAnswer(input([evidence(),bitcoin],{intent:"comparison",assets}),now)!;
 assert.match(result.answer,/Apple:/);assert.match(result.answer,/Bitcoin:/);assert.match(result.answer,/comparable financial and market evidence/);
 assert.match(composeResearchAnswer(input([evidence()],{intent:"comparison",assets}),now)!.answer,/comparison is incomplete/);
});
test("a driver question distinguishes price observations from financial statements",()=>{
 const report=evidence();
 const statement=evidence({id:"sec:financial",kind:"measurement",text:"Reported sales observation",judgments:undefined});
 assert.match(composeResearchAnswer(input([report,statement],{intent:"drivers"}),now)!.answer,/fresh measured price move is missing/);
 const quote={...statement,id:"quote:b_apple",text:"Apple reference price: USD 250"};
 assert.match(composeResearchAnswer(input([report,quote],{intent:"drivers"}),now)!.answer,/do not establish that this report caused the move/);
});
test("missing judgment factors cannot boost rank and old evidence cannot become current",()=>{
 assert.equal(judgmentStrength(evidence({judgments:{...evidence().judgments!,novelty:null}})),0);
 assert.equal(composeResearchAnswer(input([evidence({observed_at:at(1500)})]),now),null);
});
test("long headlines stay valid without splitting figures or cutting off a conclusion",()=>{
 const row=evidence({text:"Apple "+"provides an operational update ".repeat(25)+"with a reported 12.35% change"});
 const result=composeResearchAnswer(input([row]),now)!;assert.ok(result);assert.ok(result.answer.length<=900);assert.doesNotMatch(result.answer,/12\.3[^5]/);
});
test("historical questions receive a clear coverage limit rather than today's report",()=>{
 const result=composeResearchAnswer({...input([evidence()]),question:"What happened to Apple last year?"},now)!;
 assert.match(result.answer,/historical series needed/);assert.doesNotMatch(result.answer,/Apple reports stronger iPhone demand/);
});

test("no model call is made and no token is needed", async (t) => {
  t.mock.timers.enable({ apis: ["Date"], now });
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

test("low materiality stays a limited-evidence conclusion even for a financial headline",()=>{
 const row=evidence({judgments:{...evidence().judgments!,materiality:.2}});
 assert.match(composeResearchAnswer(input([row]),now)!.answer,/limited evidence of a change/);
});
