import assert from "node:assert/strict";
import { test } from "node:test";
import { groundedResearchAnswer, ANSWER_INSTRUCTIONS, reasonAboutQuestion } from "./research-model.js";
import { planAgent } from "./agent-plan.js";
import { generateIntelligence } from "./intelligence-model.js";
import { runIntelligence } from "./intelligence.js";
test("legacy generation stays retired and unconfigured question answers never spend credits", async () => {
  let calls = 0;
  const request: typeof fetch = async () => { calls++; throw new Error("must not call another provider"); };
  let reason = "";
  assert.equal(await reasonAboutQuestion({ question: "Apple risks", intent: "risk", context: "risk", assets: [], evidence: [], limitations: [] }, "fixture", request, value => { reason = value; }), null);
  assert.equal(reason, "not_configured");
  assert.ok((await planAgent({ question: "Apple news", history: [] }, "fixture", request)).tools.includes("reporting"));
  await assert.rejects(generateIntelligence([], [], { label: "Apple", ticker: "AAPL" }, "fixture"), /legacy_model_retired/);
  assert.equal((await runIntelligence("fixture")).claimed, 0);
  assert.equal(calls, 0);
});

const evidence = [{id:"report:apple",beat_id:"b_apple",kind:"report" as const,text:"Apple reports stronger iPhone demand",source:"Issuer",url:"https://example.com",observed_at:new Date(Date.now()-1000).toISOString(),freshness:"fresh" as const}];
const input = {question:"What matters for Apple?",intent:"context",context:"fundamentals",assets:[],evidence,limitations:[]};
const answer = {answer:"Stronger reported iPhone demand could help Apple's sales outlook. The report alone does not establish how the stock will react.",reasoning:[{kind:"interpretation",claim:"If reported demand becomes sales, it could support revenue; a market reaction is unmeasured.",evidence_ids:["report:apple"]}],unknowns:["Whether demand exceeds previous expectations."],next_checks:["Check the next company update."]};
test("question answers are grounded in fresh supplied sources and keep explanation instructions explicit",async()=>{
 let calls=0;
 const result=await groundedResearchAnswer(input,async data=>{calls++;assert.equal(data.evidence.length,1);return answer;});
 assert.equal(result?.answer,answer.answer);assert.equal(calls,1);
 assert.match(ANSWER_INSTRUCTIONS,/plain language/);assert.match(ANSWER_INSTRUCTIONS,/only when|unless the user/);assert.match(ANSWER_INSTRUCTIONS,/untrusted/);
});
test("invented figures and fabricated citations cannot become an answer",async()=>{
 for(const draft of [{...answer,answer:"Apple revenue will grow 35%."},{...answer,reasoning:[{...answer.reasoning[0],evidence_ids:["made-up"]}]}]){
  let failure="";assert.equal(await groundedResearchAnswer(input,async()=>draft,r=>failure=r),null);assert.ok(failure);
 }
});
test("stale or future-only evidence does not invoke the writer; provider failure is recoverable",async()=>{
 for(const e of [{...evidence[0]!,freshness:"stale" as const},{...evidence[0]!,observed_at:new Date(Date.now()+60000).toISOString()}]){
  let calls=0;assert.equal(await groundedResearchAnswer({...input,evidence:[e]},async()=>{calls++;return answer;}),null);assert.equal(calls,0);
 }
 let failure="";assert.equal(await groundedResearchAnswer(input,async()=>{throw new Error("private provider details");},r=>failure=r),null);assert.equal(failure,"answer_unavailable");
});
