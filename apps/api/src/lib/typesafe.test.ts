import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { afterEach, beforeEach, test } from "node:test";
import { NewsError } from "./news.js";
import { evaluateTypeSafe, evaluateTypeSafeTyped, type TypeSafeInput, type TypeSafeTypedInput } from "./typesafe.js";
import type { TypeSafeUsageLedger, TypeSafeUsageCompletion } from "./typesafe-usage.js";

const originalFetch = globalThis.fetch;
let previousKey: string | undefined;
beforeEach(() => { previousKey = process.env.TYPESAFE_API_KEY; process.env.TYPESAFE_API_KEY = "private-adapter-fixture-key"; });
afterEach(() => { globalThis.fetch = originalFetch; if (previousKey === undefined) delete process.env.TYPESAFE_API_KEY; else process.env.TYPESAFE_API_KEY = previousKey; });
const input = (): TypeSafeTypedInput => ({ model: "jev-1.14.0", state: { nonce: randomUUID(), beat_id: "b_123456789abc", excerpt: "Original supplied evidence" }, questions: {
  fresh: { type: "noul", instructions: "Is there a new fact relative to supplied reports?", criteria: { true: "New fact", false: "Repeat" } },
  materiality: { type: "score", instructions: "How material is the supplied fact?", criteria: ["No economic effect", "Limited effect", "Asset-wide effect", "Major effect", "Existential effect"] },
  mechanism: { type: "choice", instructions: "Which mechanism?", criteria: { revenue: "Revenue", costs: "Costs", financing: "Financing", regulation: "Regulation", tokensupplydemand: "Token supply/demand", security: "Security", unknown: null } },
  checkpoint: { type: "choice", instructions: "Which supplied milestone?", criteria: { supplied_release: { milestone: "Supplied release date" }, none: "None of the supplied milestones" } },
} });
const output = () => ({ model: "jev-1.14.0", answers: {
  fresh: { type: "noul", noul: 0.9 },
  materiality: { type: "score", score: 3.5, confidence: 0.3,
    legend: { "0": "No economic effect", "1": "Limited effect", "2": "Asset-wide effect", "3": "Major effect", "4": "Existential effect" },
    probabilities: { "0": 0, "1": 0, "2": 0, "3": 0.5, "4": 0.5 } },
  mechanism: { type: "choice", choice: "revenue", confidence: 1, probabilities: { revenue: 1, costs: 0, financing: 0, regulation: 0, tokensupplydemand: 0, security: 0, unknown: 0 } },
  checkpoint: { type: "choice", choice: "none", confidence: 0.8, probabilities: { supplied_release: 0.1, none: 0.9 } },
}, usage: { input_tokens: 100, output_tokens: 30 } });
const invalidResponse = (error: unknown) => error instanceof NewsError && error.code === "typesafe_invalid_response" && error.status === 502;
function mockLedger() {
  const starts: Parameters<TypeSafeUsageLedger["start"]>[0][] = [];
  const completions: TypeSafeUsageCompletion[] = [];
  const ledger: TypeSafeUsageLedger = { start: async value => { starts.push(value); }, complete: async (_, value) => { completions.push(value); } };
  return { ledger, starts, completions };
}

test("typed adapter sends exact official wire schemas and persists typed output after durable input", async () => {
  const request = input(); const response = output(); const { ledger, starts, completions } = mockLedger();
  const result = await evaluateTypeSafeTyped(request, async (url, init) => {
    assert.equal(starts.length, 1, "durable pending row precedes transport");
    assert.equal(url, "https://api.typesafe.ai/v1/systemone");
    assert.deepEqual(JSON.parse(String(init?.body)), request);
    assert.deepEqual(starts[0]!.request!.input, request);
    assert.equal(new Headers(init?.headers).get("authorization"), "Bearer private-adapter-fixture-key");
    assert.equal(init?.redirect, "error"); assert.ok(init?.signal);
    return Response.json(response, { headers: { "x-request-id": "typed-provider-id" } });
  }, { ledger, scope: "events", group_id: "emerging-fixture" });
  assert.deepEqual(result.answers, response.answers);
  assert.equal(result.answers.materiality!.type, "score");
  if (result.answers.materiality!.type === "score") assert.equal(result.answers.materiality!.score, 3.5, "score stays on 0..4 rubric; never coerced into probability");
  assert.equal(result.request_id, "typed-provider-id"); assert.equal(result.cached, false);
  assert.match(result.request_hash, /^[a-f0-9]{64}$/);
  assert.deepEqual(starts[0]!.request!.asset_ids, ["b_123456789abc"]);
  assert.deepEqual(completions, [{ status: "succeeded", model: response.model, ...response.usage, output: response, request_id: "typed-provider-id" }]);
  assert.doesNotMatch(JSON.stringify({ starts, completions }), /private-adapter-fixture-key|authorization/i);
});

test("legacy Noul callers keep their original result shape", async () => {
  const request: TypeSafeInput = { model: "jev-test", state: {}, questions: { q: { type: "noul", instructions: { question: "Relevant?" }, criteria: { true: "Yes", false: "No" } } } };
  const result = await evaluateTypeSafe(request, async () => Response.json({ model: "jev-test", answers: { q: { type: "noul", noul: 0 } }, usage: { input_tokens: 0, output_tokens: 0 } }));
  const probability: number = result.answers.q!.noul;
  assert.equal(probability, 0);
  await assert.rejects(evaluateTypeSafe(request, async () => Response.json({ model: "jev-test", answers: { q: output().answers.mechanism }, usage: output().usage })), invalidResponse);
});

test("strict validation rejects wrong requested types, extra/missing answers, ranges and inconsistent criteria", async () => {
  const mutations: Array<(value: any) => void> = [
    value => { delete value.answers.fresh; },
    value => { value.answers.extra = value.answers.fresh; },
    value => { value.answers.fresh = value.answers.materiality; },
    value => { value.answers.materiality = value.answers.mechanism; },
    value => { value.answers.mechanism = value.answers.fresh; },
    value => { value.answers.fresh.noul = 1.01; },
    value => { value.answers.fresh.noul = "0.9"; },
    value => { value.answers.fresh.score = 0.5; },
    value => { value.answers.materiality.score = 4.1; },
    value => { value.answers.materiality.score = -0.1; },
    value => { value.answers.materiality.score = 2; },
    value => { value.answers.materiality.confidence = 1.01; },
    value => { value.answers.materiality.probabilities["4"] = -0.1; },
    value => { delete value.answers.materiality.probabilities["0"]; },
    value => { value.answers.materiality.probabilities["5"] = 0; },
    value => { value.answers.materiality.probabilities["4"] = 0.9; },
    value => { value.answers.materiality.legend["4"] = "Different rubric"; },
    value => { delete value.answers.materiality.legend["0"]; },
    value => { value.answers.materiality.legend["5"] = "Unrequested level"; },
    value => { value.answers.mechanism.choice = "invented"; },
    value => { value.answers.mechanism.choice = "costs"; },
    value => { value.answers.mechanism.confidence = null; },
    value => { value.answers.mechanism.probabilities.revenue = 1.1; },
    value => { delete value.answers.mechanism.probabilities.costs; },
    value => { value.answers.mechanism.probabilities.invented = 0; },
    value => { value.answers.checkpoint.choice = "unsupplied_milestone"; },
    value => { value.usage.input_tokens = -1; },
    value => { value.usage.output_tokens = 0.5; },
  ];
  for (const mutate of mutations) {
    const response = output(); mutate(response);
    const { ledger, completions } = mockLedger();
    await assert.rejects(evaluateTypeSafeTyped(input(), async () => Response.json(response), { ledger }), invalidResponse);
    assert.deepEqual(completions, [{ status: "failed", failure_code: "typesafe_invalid_response" }]);
  }
});

test("duplicate JSON members and prototype-special extras never overwrite or disappear from accepted answers", async () => {
  const text = JSON.stringify(output());
  for (const duplicate of [
    text.replace('"fresh":', '"fresh":{"type":"noul","noul":0.1},"fresh":'),
    text.replace('"fresh":', '"\\u0066resh":{"type":"noul","noul":0.1},"fresh":'),
    text.replace('"revenue":1', '"revenue":0,"revenue":1'),
    text.replace('"score":3.5', '"score":0,"score":3.5'),
    text.replace('"fresh":', '"__proto__":{"type":"noul","noul":0.1},"fresh":'),
    text.replace('"revenue":1', '"__proto__":0,"revenue":1'),
    text.replace('"0":"No economic effect"', '"__proto__":"Extra level","0":"No economic effect"'),
  ]) await assert.rejects(evaluateTypeSafeTyped(input(), async () => new Response(duplicate)), invalidResponse);
});

test("bounded valid structured criteria, rounded distributions and tied choices are retained unmodified", async () => {
  const request = input(); const response = output();
  request.questions.materiality = { type: "score", instructions: ["Structured instructions"], criteria: [{ meaning: "Low", examples: ["a"] }, ["Medium"], "High"] };
  response.answers.materiality = { type: "score", score: 1, confidence: 0, legend: { "0": { examples: ["a"], meaning: "Low" }, "1": ["Medium"], "2": "High" }, probabilities: { "0": 0.333, "1": 0.333, "2": 0.333 } } as any;
  response.answers.checkpoint = { type: "choice", choice: "none", confidence: 0, probabilities: { supplied_release: 0.5, none: 0.5 } };
  const result = await evaluateTypeSafeTyped(request, async () => Response.json(response));
  assert.deepEqual(result.answers, response.answers);
  // Canonical OpenAPI permits one level, although the prose recommends two or more.
  const single: TypeSafeTypedInput = { model: "jev-test", state: {}, questions: { q: { type: "score", instructions: "Single level", criteria: ["Only level"] } } };
  const singleAnswer = { type: "score", score: 0, confidence: 1, legend: { "0": "Only level" }, probabilities: { "0": 1 } };
  assert.deepEqual((await evaluateTypeSafeTyped(single, async () => Response.json({ model: "jev-test", answers: { q: singleAnswer }, usage: output().usage }))).answers.q, singleAnswer);
});

test("adapter accepts feasible independently rounded Score/Choice values without rewriting output", async () => {
  for (const [probabilities, score] of [
    [[.10, .10, .20, .30, .30], 2.63],
    [[.24, .24, .24, .13, .13], 1.66],
    [[.11, .11, .21, .30, .29], 2.56],
  ] as Array<[number[], number]>) {
    const request = input(), response = output();
    response.answers.materiality.score = score;
    response.answers.materiality.probabilities = Object.fromEntries(probabilities.map((value, index) => [String(index), value])) as typeof response.answers.materiality.probabilities;
    const options = ["revenue", "costs", "financing", "regulation", "tokensupplydemand"];
    request.questions.mechanism = { type: "choice", instructions: "Which channel?", criteria: Object.fromEntries(options.map(option => [option, option])) };
    response.answers.mechanism.choice = options[probabilities.indexOf(Math.max(...probabilities))]!;
    response.answers.mechanism.probabilities = Object.fromEntries(options.map((option, index) => [option, probabilities[index]!])) as typeof response.answers.mechanism.probabilities;
    const result = await evaluateTypeSafeTyped(request, async () => Response.json(response));
    assert.deepEqual(result.answers, response.answers);
    response.answers.materiality.score = 0;
    await assert.rejects(evaluateTypeSafeTyped(request, async () => Response.json(response)), invalidResponse);
  }
});

test("100 questions and 128k request/response bounds fail before transport or acceptance", async () => {
  let calls = 0;
  const fetcher: typeof fetch = async (_, init) => { calls++; const submitted = JSON.parse(String(init?.body)); return Response.json({ model: "jev-test", answers: Object.fromEntries(Object.keys(submitted.questions).map(id => [id, { type: "noul", noul: 0.5 }])), usage: { input_tokens: 1, output_tokens: 1 } }); };
  const noul = input().questions.fresh!;
  const valid: TypeSafeTypedInput = { model: "jev-test", state: {}, questions: Object.fromEntries(Array.from({ length: 100 }, (_, i) => [`q${i}`, noul])) };
  assert.equal(Object.keys((await evaluateTypeSafeTyped(valid, fetcher)).answers).length, 100);
  for (const request of [{ ...valid, questions: {} }, { ...valid, questions: { ...valid.questions, extra: noul } }, { ...valid, state: { text: "x".repeat(128_000) } }])
    await assert.rejects(evaluateTypeSafeTyped(request, fetcher), (error: unknown) => error instanceof NewsError && error.code === "evaluation_too_large");
  assert.equal(calls, 1);
  await assert.rejects(evaluateTypeSafeTyped(input(), async () => new Response("x".repeat(128_001))), invalidResponse);
});

test("invalid question rubrics/options never reach transport", async () => {
  let calls = 0;
  const badQuestions = [
    { type: "score", instructions: "Rate", criteria: [] },
    { type: "score", instructions: "Rate", criteria: Array(11).fill("Level") },
    { type: "score", instructions: "Rate", criteria: ["Low", null] },
    { type: "choice", instructions: "Select", criteria: {} },
    { type: "choice", instructions: "Select", criteria: Object.fromEntries(Array.from({ length: 256 }, (_, i) => [`o${i}`, null])) },
    { type: "choice", instructions: "Select", criteria: ["Wrong shape"] },
    { type: "box", instructions: "Not supported" },
  ];
  for (const question of badQuestions) await assert.rejects(evaluateTypeSafeTyped({ ...input(), questions: { q: question } } as TypeSafeTypedInput, async () => { calls++; return Response.json({}); }), (error: unknown) => error instanceof NewsError && error.code === "typesafe_invalid_input");
  assert.equal(calls, 0);
});

test("both adapters share the two in-flight limit, including durable pending writes", async () => {
  const releases: Array<() => void> = [];
  const ledger: TypeSafeUsageLedger = { start: () => new Promise<void>(resolve => releases.push(resolve)), complete: async () => {} };
  const legacy: TypeSafeInput = { model: "jev-test", state: {}, questions: { q: { type: "noul", instructions: "Question", criteria: { true: "Yes", false: "No" } } } };
  const first = evaluateTypeSafeTyped(input(), async () => Response.json(output()), { ledger });
  const second = evaluateTypeSafe(legacy, async () => Response.json({ model: "jev-test", answers: { q: { type: "noul", noul: 1 } }, usage: { input_tokens: 1, output_tokens: 1 } }), { ledger });
  try { await assert.rejects(evaluateTypeSafeTyped(input(), async () => { throw new Error("must not send"); }), (error: unknown) => error instanceof NewsError && error.code === "typesafe_busy"); }
  finally { releases.forEach(release => release()); await Promise.all([first, second]); }
  assert.equal((await evaluateTypeSafeTyped(input(), async () => Response.json(output()))).cached, false);
});

test("ledger failure prevents transport and provider failures never leak", async () => {
  let calls = 0;
  await assert.rejects(evaluateTypeSafeTyped(input(), async () => { calls++; return Response.json(output()); }, { ledger: { start: async () => { throw new Error("private db secret"); }, complete: async () => {} } }), (error: unknown) => error instanceof NewsError && error.code === "typesafe_usage_unavailable" && !error.message.includes("secret"));
  assert.equal(calls, 0);
  for (const fetcher of [async () => new Response("private provider secret", { status: 429 }), async () => new Response("private provider secret", { status: 401 }), async () => { throw new Error("private transport secret"); }, async () => new Response("private bad JSON")]) {
    const { ledger, completions } = mockLedger();
    await assert.rejects(evaluateTypeSafeTyped(input(), fetcher, { ledger }), (error: unknown) => error instanceof NewsError && !/private|secret/.test(error.message));
    assert.equal(completions[0]!.status, "failed");
    assert.doesNotMatch(JSON.stringify(completions), /private|secret/);
  }
});

test("completion storage outage leaves durable pending visible and logs only a fixed redacted warning", async () => {
  const warnings: unknown[][] = [];
  const oldWarn = console.warn; console.warn = (...values: unknown[]) => { warnings.push(values); };
  let starts = 0;
  const ledger: TypeSafeUsageLedger = { start: async () => { starts++; }, complete: async () => { throw new Error("private completion secret"); } };
  try {
    const result = await evaluateTypeSafeTyped(input(), async () => Response.json(output()), { ledger });
    assert.equal(starts, 1); assert.deepEqual(result.answers, output().answers);
    assert.deepEqual(warnings, [["TypeSafe usage completion unavailable; durable attempt remains unresolved."]]);
    assert.doesNotMatch(JSON.stringify(warnings), /private|secret/);
  } finally { console.warn = oldWarn; }
});

test("input snapshot keeps durable data, transport, hash and requested validation aligned across caller mutation", async () => {
  const request = input(); const expected = structuredClone(request);
  const ledger: TypeSafeUsageLedger = { start: async attempt => {
    request.questions.materiality = { type: "score", instructions: "Mutated", criteria: ["Different", "Levels"] };
    assert.deepEqual(attempt.request!.input, expected);
  }, complete: async () => {} };
  await evaluateTypeSafeTyped(request, async (_, init) => { assert.deepEqual(JSON.parse(String(init?.body)), expected); return Response.json(output()); }, { ledger });
});

test("bounds count UTF-8 bytes, accept exactly 128000, and reject non-JSON or unconfigured calls locally", async () => {
  const request = input(); request.state = { padding: "" };
  const bytes = Buffer.byteLength(JSON.stringify(request));
  (request.state as { padding: string }).padding = "x".repeat(128_000 - bytes);
  assert.equal(Buffer.byteLength(JSON.stringify(request)), 128_000);
  assert.equal((await evaluateTypeSafeTyped(request, async () => Response.json(output()))).cached, false);
  (request.state as { padding: string }).padding += "é";
  await assert.rejects(evaluateTypeSafeTyped(request, async () => { throw new Error("must not send"); }), (error: unknown) => error instanceof NewsError && error.code === "evaluation_too_large");
  const response = { ...output(), padding: "" };
  response.padding = "x".repeat(128_000 - Buffer.byteLength(JSON.stringify(response)));
  assert.deepEqual((await evaluateTypeSafeTyped(input(), async () => Response.json(response))).answers, output().answers);
  response.padding += "é";
  await assert.rejects(evaluateTypeSafeTyped(input(), async () => Response.json(response)), invalidResponse);
  const circular = input(); (circular.state as any).self = circular;
  for (const invalid of [circular, { ...input(), state: { integer: 1n } }]) await assert.rejects(evaluateTypeSafeTyped(invalid, async () => { throw new Error("must not send"); }), (error: unknown) => error instanceof NewsError && error.code === "typesafe_invalid_input");
  delete process.env.TYPESAFE_API_KEY;
  await assert.rejects(evaluateTypeSafeTyped(input(), async () => { throw new Error("must not send"); }), (error: unknown) => error instanceof NewsError && error.code === "typesafe_not_configured");
});

test("runtime typed cache shares pending tasks, skips ledger on hits and evicts failures; injected transports bypass it", async () => {
  const request = input(); const { ledger, starts } = mockLedger(); let calls = 0;
  globalThis.fetch = async () => { calls++; return Response.json(output()); };
  const [first, second] = await Promise.all([evaluateTypeSafeTyped(request, undefined, { ledger }), evaluateTypeSafeTyped(request, undefined, { ledger })]);
  assert.equal(first.cached, false); assert.equal(second.cached, true); assert.equal(calls, 1); assert.equal(starts.length, 1);
  assert.equal((await evaluateTypeSafeTyped(request, undefined, { ledger })).cached, true);
  assert.equal(starts.length, 1);
  const changed = structuredClone(request); changed.questions.mechanism = { type: "choice", instructions: "Different question", criteria: { none: null } };
  await assert.rejects(evaluateTypeSafeTyped(changed, undefined, { ledger }), invalidResponse);
  assert.equal(calls, 2, "typed criteria/instructions are part of hash");
  const failed = input(); let fail = true;
  globalThis.fetch = async () => { calls++; return fail ? new Response("private failure", { status: 500 }) : Response.json(output()); };
  await assert.rejects(evaluateTypeSafeTyped(failed, undefined, { ledger }), NewsError);
  fail = false;
  assert.equal((await evaluateTypeSafeTyped(failed, undefined, { ledger })).cached, false);
  const injected: typeof fetch = async () => { calls++; return Response.json(output()); };
  assert.equal((await evaluateTypeSafeTyped(request, injected, { ledger })).cached, false);
  assert.equal((await evaluateTypeSafeTyped(request, injected, { ledger })).cached, false);
});
