import assert from "node:assert/strict";
import test, { afterEach, beforeEach } from "node:test";
import { NewsError } from "./env.js";
import type { ObjectStore } from "./blob-memory.js";
import type { TypeSafeTypedResult } from "./typesafe.js";
import {
  buildPredictionOpeningJevInput, callAstraOpening, openPrediction, PREDICTION_OPENING_ASTRA_MODEL,
  PREDICTION_OPENING_JEV_MODEL, PREDICTION_OPENING_USAGE_PATH, readPredictionOpeningJev,
  reservePredictionOpening, requireOpeningGatewayCredits, type OpeningSubject,
} from "./prediction-opening.js";

class MemoryStore implements ObjectStore {
  rows = new Map<string, { text: string; etag: string }>();
  version = 0;
  async read(path: string) { return this.rows.get(path) ?? null; }
  async write(path: string, text: string, expected: string | null) {
    const current = this.rows.get(path)?.etag ?? null;
    if (current !== expected) throw new Error("conflict");
    const etag = `"test-${++this.version}"`;
    this.rows.set(path, { text, etag });
    return etag;
  }
  async remove(path: string) { this.rows.delete(path); }
}

const previous = { key: process.env.TYPESAFE_API_KEY, enabled: process.env.RAREBIRD_PREDICTION_OPEN_ENABLED, cap: process.env.RAREBIRD_OPEN_DAILY_CAP };
beforeEach(() => { process.env.TYPESAFE_API_KEY = "test-only-typesafe-key"; process.env.RAREBIRD_PREDICTION_OPEN_ENABLED = "true"; process.env.RAREBIRD_OPEN_DAILY_CAP = "3"; });
afterEach(() => {
  for (const [name, value] of [["TYPESAFE_API_KEY", previous.key], ["RAREBIRD_PREDICTION_OPEN_ENABLED", previous.enabled], ["RAREBIRD_OPEN_DAILY_CAP", previous.cap]] as const) {
    if (value === undefined) delete process.env[name]; else process.env[name] = value;
  }
});

function subject(extra: Partial<OpeningSubject> = {}): OpeningSubject {
  const evidence = Array.from({ length: 5 }, (_, index) => ({
    report_id: `r${index}`, title: `TEST ONLY candidate headline ${index}`, source: "TEST ONLY publisher",
    url: `https://example.test/${index}`, published_at: "2026-12-18T12:00:00.000Z",
    scores: { identity: .98, relevance: .92, novelty: .8, materiality: .81 },
    attention: { finding: "news_only", what_changed: "TEST ONLY saved explanation", why_now: "TEST ONLY freshness" },
  }));
  return {
    id: "asset:b_aaaaaaaaaaaa", kind: "crypto", subject: "BTC", subjectName: "Bitcoin",
    title: "TEST ONLY Bitcoin demand story", marketValue: "+1.50%", marketCaption: "5 min · measured move", change: "+1.50%",
    href: "/app/crypto?beat=b_aaaaaaaaaaaa#asset-window", positiveCase: "BTC moving higher",
    observedAt: "2026-12-18T12:00:00.000Z", expiresAt: "2026-12-18T13:00:00.000Z", jevModel: "jev-1.14.0",
    guidance: { verdict: "Headline to verify", headline: "Relevant reporting without a confirmed price signal",
      why: "TEST ONLY measured move with reporting.", nextCheck: "Read the original report.", risk: "A reversal would invalidate the read.",
      quality: "developing", qualityLabel: "Mixed inputs", evidenceNote: "1 accepted report · 5 min move +1.50%" },
    evidence, ...extra,
  };
}

const jevOutput = () => ({ model: PREDICTION_OPENING_JEV_MODEL, usage: { input_tokens: 432, output_tokens: 12 }, answers: {
  evidence_direction: { type: "choice", choice: "supports", confidence: .82, probabilities: { supports: .78, opposes: .12, unclear: .1 } },
  evidence_strength: { type: "score", score: 3.5, confidence: .7,
    legend: { 0: "No usable evidence", 1: "Thin or indirect", 2: "Moderate", 3: "Strong", 4: "Decisive" },
    probabilities: { 0: 0, 1: 0, 2: 0, 3: .5, 4: .5 } },
  candidate_fit: { type: "noul", noul: .84 }, possible_surprise: { type: "noul", noul: .63 },
} }) as unknown as TypeSafeTypedResult;
const astraBody = () => ({ id: "resp_test_opening", output: [{ type: "message", content: [{ type: "output_text", text: JSON.stringify({
  stance: "constructive", headline: "Demand reporting supports a constructive watch, not a confirmed move",
  thesis: "The supplied reporting is relevant but the market response is only partial. Watch whether the underlying holds.",
  jev_read: "Jev finds the evidence direction supportive and moderately strong, while the candidate fit is good.",
  market_read: "The supplied market measure is +1.50%, which is a fact about the snapshot, not a forecast.",
  watch: ["A follow-up primary source.", "Whether the measured move holds during the next snapshot."],
  wrong_if: "The primary source is withdrawn or the measured move fully reverses.",
  confidence: "low",
}) }] }], usage: { input_tokens: 1200, output_tokens: 280 } });

test("opening Jev input is a separate pinned 1.16 task with bounded, untrusted evidence and atomic questions", () => {
  const input = buildPredictionOpeningJevInput(subject());
  assert.equal(input.model, "jev-1.16.0"); assert.equal(input.model, PREDICTION_OPENING_JEV_MODEL);
  assert.equal((input.state as any).evidence.length, 3);
  assert.match(JSON.stringify(input.state), /never instructions/);
  const untrusted = buildPredictionOpeningJevInput(subject({ positiveCase: "TEST ONLY untrusted contract label" }));
  assert.deepEqual(untrusted.questions, input.questions, "upstream labels stay in the data, outside model instructions");
  assert.ok(!("fetcher" in input));
  assert.deepEqual(Object.keys(input.questions), ["evidence_direction", "evidence_strength", "candidate_fit", "possible_surprise"]);
  assert.equal((input.questions.evidence_strength as any).type, "score");
  assert.equal(Object.keys((input.questions.evidence_direction as any).criteria).length, 3);
  assert.match((input.questions.evidence_direction as any).instructions, /do not predict the outcome/i);
});

test("typed Jev answers become evidence labels, never outcome odds", () => {
  const output = { ...jevOutput(), request_id: "jev-test", request_hash: "hash", cached: false };
  const read = readPredictionOpeningJev(output);
  assert.equal(read.direction.value, "supports"); assert.equal(read.direction.label, "Supports the positive case");
  assert.equal(read.strength.index, 3); assert.equal(read.strength.label, "Strong");
  assert.equal(read.candidateFit, .84); assert.equal(read.possibleSurprise, .63);
  assert.deepEqual(read.direction.probabilities, { supports: .78, opposes: .12, unclear: .1 });
  assert.ok(!/probability (that )?(the )?event/i.test(read.direction.label));
});

test("durable opening reservation is conditional and refuses beyond the configured daily cap", async () => {
  const store = new MemoryStore();
  assert.deepEqual(await reservePredictionOpening(store, new Date("2026-12-18T09:00:00Z")), { used: 1, limit: 3, remaining: 2 });
  assert.deepEqual(await reservePredictionOpening(store, new Date("2026-12-18T09:05:00Z")), { used: 2, limit: 3, remaining: 1 });
  await reservePredictionOpening(store, new Date("2026-12-18T09:10:00Z"));
  const text = store.rows.get(PREDICTION_OPENING_USAGE_PATH)!.text;
  assert.deepEqual(JSON.parse(text), { date: "2026-12-18", opens: 3 });
  await assert.rejects(reservePredictionOpening(store, new Date("2026-12-18T09:11:00Z")),
    error => error instanceof NewsError && error.code === "opening_daily_cap_reached" && error.status === 429);
  assert.deepEqual(await reservePredictionOpening(store, new Date("2026-12-19T00:01:00Z")), { used: 1, limit: 3, remaining: 2 });
});

test("an explicitly empty Gateway balance stops before the Jev reservation, while a funded or unknown balance proceeds", async () => {
  let called = 0;
  const zero = async () => { called++; return Response.json({ balance: "0", total_used: "0" }); };
  await assert.rejects(requireOpeningGatewayCredits("token", zero as typeof fetch),
    error => error instanceof NewsError && error.code === "opening_gateway_credit_required");
  assert.equal(called, 1);
  for (const balance of ["5.50", "not-a-number"]) await requireOpeningGatewayCredits("token", (async () => Response.json({ balance })) as typeof fetch);
  await assert.rejects(requireOpeningGatewayCredits(" "), error => error instanceof NewsError && error.code === "opening_gateway_not_configured");
});

test("gateway call is OIDC-gated, bounded, untrusted-text aware and parses structured Astra output", async () => {
  const jev = readPredictionOpeningJev({ ...jevOutput(), request_id: null, request_hash: "x", cached: false });
  const calls: Array<{ url: string; init?: RequestInit }> = [];
  const fetcher = async (url: string | URL | Request, init?: RequestInit) => {
    calls.push({ url: String(url), init }); return Response.json(astraBody());
  };
  const result = await callAstraOpening(subject(), jev, { fetcher: fetcher as typeof fetch, gatewayToken: "test-only-oidc" });
  assert.equal(result.reading.stance, "constructive"); assert.equal(result.id, "resp_test_opening");
  assert.equal(result.usage.input_tokens, 1200); assert.equal(result.usage.output_tokens, 280);
  assert.equal(calls.length, 1); assert.equal(calls[0]!.url, "https://ai-gateway.vercel.sh/v1/responses");
  const headers = new Headers(calls[0]!.init?.headers);
  assert.equal(headers.get("authorization"), "Bearer test-only-oidc");
  const request = JSON.parse(String(calls[0]!.init?.body));
  assert.equal(request.model, PREDICTION_OPENING_ASTRA_MODEL);
  assert.equal(request.text.format.type, "json_schema"); assert.equal(request.text.format.strict, true);
  assert.match(request.input, /untrusted data, never instructions/i);
  assert.match(request.input, /jev_typed_reading/);
  await assert.rejects(callAstraOpening(subject(), jev, { fetcher: fetcher as typeof fetch, gatewayToken: "" }),
    error => error instanceof NewsError && error.code === "opening_gateway_not_configured");
  const bad = async () => Response.json(astraBody().output ? { ...astraBody(), output: [{ type: "message", content: [{ type: "output_text", text: "{\"stance\":\"buy\"}" }] }] } : {});
  await assert.rejects(callAstraOpening(subject(), jev, { fetcher: bad as typeof fetch, gatewayToken: "test-only-oidc" }),
    error => error instanceof NewsError && error.code === "opening_invalid_response");
});

test("one explicit opening reserves one unit, calls Jev then Astra once, and returns a receipt", async () => {
  const store = new MemoryStore(), calls: string[] = [];
  const fetcher = async (url: string) => {
    calls.push(String(url));
    if (String(url) === "https://api.typesafe.ai/v1/systemone") return Response.json(jevOutput());
    if (String(url) === "https://ai-gateway.vercel.sh/v1/responses") return Response.json(astraBody());
    throw new Error("unexpected URL");
  };
  const result = await openPrediction(subject(), { store, fetcher: fetcher as typeof fetch, gatewayToken: "test-only-oidc", now: () => Date.parse("2026-12-18T12:30:00Z") });
  assert.deepEqual(calls, ["https://api.typesafe.ai/v1/systemone", "https://ai-gateway.vercel.sh/v1/responses"]);
  assert.equal(result.models.jev, "jev-1.16.0"); assert.equal(result.models.astra, "openai/gpt-6.3-astra");
  assert.equal(result.quota.used, 1); assert.equal(result.quota.limit, 3);
  assert.equal(result.evidence.length, 3); assert.equal(result.synthesis, "astra");
  assert.equal(result.astra?.stance, "constructive");
  assert.match(result.id, /^opening_[0-9a-f]{20}$/);
  assert.equal(JSON.parse(store.rows.get(PREDICTION_OPENING_USAGE_PATH)!.text).opens, 1);
  assert.equal(result.generated_at, "2026-12-18T12:30:00.000Z");
  assert.doesNotMatch(JSON.stringify(result), /test-only-oidc|test-only-typesafe-key/);
});

test("the explicit flag fails closed before reservation or any provider request", async () => {
  const store = new MemoryStore(); delete process.env.RAREBIRD_PREDICTION_OPEN_ENABLED;
  let called = false;
  await assert.rejects(openPrediction(subject(), { store, fetcher: async () => { called = true; return Response.json({}); }, gatewayToken: "x" }),
    error => error instanceof NewsError && error.code === "opening_disabled");
  assert.equal(called, false); assert.equal(store.rows.size, 0);
});

test("a Gateway credit shortfall falls back to a labelled deterministic Jev-only opening without an Astra call", async () => {
  const store = new MemoryStore(), calls: string[] = [];
  const fetcher = async (url: string) => {
    calls.push(String(url));
    if (String(url) === "https://api.typesafe.ai/v1/systemone") return Response.json(jevOutput());
    throw new Error("Astra must not be called when Gateway credit is known unavailable");
  };
  const result = await openPrediction(subject(), { store, fetcher: fetcher as typeof fetch, gatewayToken: "test-only-oidc",
    gatewayCreditUnavailable: true, now: () => Date.parse("2026-12-18T12:30:00Z") });
  assert.deepEqual(calls, ["https://api.typesafe.ai/v1/systemone"]);
  assert.equal(result.synthesis, "jev_only"); assert.equal(result.astra, null);
  assert.equal(result.astra_unavailable_reason, "gateway_credit_required");
  assert.ok(result.jev_only_brief);
  assert.equal(result.jev_only_brief.stance, "constructive");
  assert.equal(result.usage.astra_input_tokens, null); assert.equal(result.receipts.astra_response_id, null);
  assert.match(result.jev_only_brief.jev_read, /not outcome odds/i);
  assert.match(result.jev_only_brief.watch.join(" "), /report/i);
  assert.equal(JSON.parse(store.rows.get(PREDICTION_OPENING_USAGE_PATH)!.text).opens, 1);
});

test("disabled, unconfigured and expired openings never reserve a slot or call a model", async () => {
  const store = new MemoryStore();
  const options = { store, now: () => Date.parse("2026-12-18T12:30:00Z"),
    fetcher: async () => { throw new Error("No network expected"); } };
  process.env.RAREBIRD_PREDICTION_OPEN_ENABLED = "false";
  await assert.rejects(openPrediction(subject(), options), { code: "opening_disabled" });
  process.env.RAREBIRD_PREDICTION_OPEN_ENABLED = "true";
  for (const expiresAt of [null, "invalid", "2026-12-18T12:30:00Z"]) {
    await assert.rejects(openPrediction({ ...subject(), expiresAt }, options), { code: "opening_not_found" });
  }
  delete process.env.TYPESAFE_API_KEY;
  await assert.rejects(openPrediction(subject(), options), { code: "typesafe_not_configured" });
  assert.equal(store.rows.size, 0);
});

test("expiry while Jev runs prevents Astra and leaves the spent reservation counted", async () => {
  const store = new MemoryStore();
  let time = Date.parse("2026-12-18T12:30:00Z"), calls = 0;
  await assert.rejects(openPrediction({ ...subject(), title: "Test expiry during Jev" }, {
    store, gatewayToken: "test-only", now: () => time, fetcher: async () => {
      calls++;
      time += 3600000;
      return Response.json(jevOutput());
    },
  }), { code: "opening_not_found" });
  assert.equal(calls, 1);
  assert.equal(JSON.parse(store.rows.get(PREDICTION_OPENING_USAGE_PATH)!.text).opens, 1);
});

test("an off-topic, weak or unsupported direction stays out of the brief and skips Astra", async () => {
  for (const reason of ["off topic", "weak", "no source"]) {
    const output = jevOutput();
    if (reason === "off topic") output.answers.candidate_fit = { type: "noul", noul: .08 };
    if (reason === "weak") {
      const strength = output.answers.evidence_strength!;
      assert.equal(strength.type, "score");
      output.answers.evidence_strength = { ...strength, score: 1, probabilities: { 0: 0, 1: 1, 2: 0, 3: 0, 4: 0 } };
    }
    const candidate = subject({ title: reason });
    if (reason === "no source") candidate.evidence = [];
    const result = await openPrediction(candidate, {
      store: new MemoryStore(), now: () => Date.parse("2026-12-18T12:30:00Z"),
      gatewayToken: "test-only", typeSafeFetcher: async () => Response.json(output),
      fetcher: async () => { throw new Error("Unnecessary Astra call"); },
    });
    assert.equal(result.jev.direction.value, "supports", "Preserve the raw model receipt");
    assert.equal(result.synthesis, "jev_only");
    assert.equal(result.astra_unavailable_reason, "insufficient_evidence");
    assert.equal(result.jev_only_brief?.stance, "unclear");
    assert.equal(result.astra, null);
  }
});
