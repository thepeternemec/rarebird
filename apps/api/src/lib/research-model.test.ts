import assert from "node:assert/strict";
import { test } from "node:test";
import { groundedResearchAnswer, ANSWER_INSTRUCTIONS, reasonAboutQuestion, answerCredential, classifyAnswerFailure, answerProvider, openAiCompatibleAnswer } from "./research-model.js";
import { planAgent } from "./agent-plan.js";
import { env } from "@rarebird/db";
import { generateIntelligence } from "./intelligence-model.js";
import { runIntelligence } from "./intelligence.js";
test("an operator's own provider key is preferred over gateway credit", () => {
  const keys = ["OPENAI_API_KEY", "AI_GATEWAY_API_KEY", "VERCEL_OIDC_TOKEN"] as const;
  const before = Object.fromEntries(keys.map(k => [k, process.env[k]]));
  try {
    for (const key of keys) delete process.env[key];
    // Nothing configured, or only a request token: the gateway is the fallback.
    assert.equal(answerProvider(null), null);
    assert.equal(answerProvider("oidc-token")?.kind, "gateway");
    // A provider key the operator already pays for wins over gateway credit.
    process.env.OPENAI_API_KEY = "sk-operator";
    const provider = answerProvider("oidc-token");
    assert.equal(provider?.kind, "openai");
    assert.equal(provider?.apiKey, "sk-operator");
  } finally {
    for (const key of keys) {
      if (before[key] === undefined) delete process.env[key]; else process.env[key] = before[key];
    }
  }
});

test("the OpenAI-compatible call constrains the response and maps provider errors", async () => {
  let seen: { url: string; body: any; auth: string | null } | undefined;
  const request: typeof fetch = async (url, init) => {
    seen = { url: String(url), body: JSON.parse(String(init?.body)), auth: new Headers(init?.headers).get("authorization") };
    return new Response(JSON.stringify({ choices: [{ message: { content: JSON.stringify({ answer: "ok" }) } }] }), { status: 200, headers: { "content-type": "application/json" } });
  };
  const result = await openAiCompatibleAnswer({ kind: "openai", apiKey: "sk-test", baseUrl: "https://example.test/v1" },
    { question: "q", intent: "context", context: "fundamentals", assets: [], evidence: [], limitations: [] }, request);
  assert.deepEqual(result, { answer: "ok" });
  assert.equal(seen?.url, "https://example.test/v1/chat/completions");
  assert.equal(seen?.auth, "Bearer sk-test");
  assert.equal(seen?.body.response_format.type, "json_schema");
  assert.equal(seen?.body.response_format.json_schema.strict, true);
  assert.equal(seen?.body.response_format.json_schema.schema.additionalProperties, false);
  assert.match(seen?.body.messages[0].content, /plain language/);

  const failing: typeof fetch = async () => new Response("nope", { status: 402 });
  await assert.rejects(() => openAiCompatibleAnswer({ kind: "openai", apiKey: "k", baseUrl: "https://example.test/v1" },
    { question: "q", intent: "context", context: "fundamentals", assets: [], evidence: [], limitations: [] }, failing),
    (error: any) => error.statusCode === 402);
});

test("a request-scoped OIDC token authenticates the writer instead of being ignored", () => {
  // The route supplies this header; the gateway SDK only reads its own env key.
  assert.equal(answerCredential("oidc-token-from-request"), "oidc-token-from-request");
  assert.equal(answerCredential("  spaced  "), "spaced");
  assert.equal(answerCredential(null), env("AI_GATEWAY_API_KEY") ?? env("VERCEL_OIDC_TOKEN") ?? null);
});

test("provider failures are reported as their class, never as raw detail", () => {
  assert.match(classifyAnswerFailure({ statusCode: 401 }), /^not_configured/);
  assert.match(classifyAnswerFailure({ statusCode: 403 }), /^not_configured/);
  assert.match(classifyAnswerFailure({ statusCode: 402 }), /^answer_no_credit/);
  assert.match(classifyAnswerFailure({ statusCode: 429 }), /^answer_rate_limited/);
  assert.match(classifyAnswerFailure({ statusCode: 404 }), /^answer_model_unavailable/);
  assert.match(classifyAnswerFailure({ name: "TimeoutError" }), /^answer_timeout/);
  assert.match(classifyAnswerFailure(new Error("private provider details")), /^answer_unavailable/);
  // The class never contains provider text.
  assert.doesNotMatch(classifyAnswerFailure(new Error("secret sk-live-123")), /secret|sk-live/);
});

test("legacy generation stays retired and unconfigured question answers never spend credits", async () => {
  let calls = 0;
  const request: typeof fetch = async () => { calls++; throw new Error("must not call another provider"); };
  let reason = "";
  // A credential is accepted, so the writer reaches the grounding gate and still
  // makes no provider call when there is no fresh evidence to stand on.
  assert.equal(await reasonAboutQuestion({ question: "Apple risks", intent: "risk", context: "risk", assets: [], evidence: [], limitations: [] }, "fixture", request, value => { reason = value; }), null);
  assert.equal(reason, "insufficient_evidence");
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
 let failure="";assert.equal(await groundedResearchAnswer(input,async()=>{throw new Error("private provider details");},r=>failure=r),null);assert.match(failure,/^answer_unavailable/);
});
