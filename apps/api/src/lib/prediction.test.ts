import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { test } from "node:test";
import { SEED_BEATS, PredictionRequestSchema } from "@rarebird/contracts";
import app from "../index.js";
import { stories, NewsError } from "./news.js";
import { storyView } from "./cluster.js";
import { askJev, type JevResponse } from "./prediction-model.js";
import { predictQuestion, predictionExamples } from "./prediction.js";

const now = Date.parse("2026-11-30T15:00:00Z");
const nvidia = SEED_BEATS.find(a => a.ticker === "NVDA")!;
const apple = SEED_BEATS.find(a => a.ticker === "AAPL")!;
const request = { ...predictionExamples[0]!.request, beat_ids: [nvidia.beat_id] };
const noul = (value: number) => ({ type: "noul" as const, noul: value });
function model(p = 0.5, binary = 0.95, relevance = 0.95): JevResponse {
  return { model: "jev-1.14.0", answers: { event: noul(p), binary_question: noul(binary), relevant_evidence: noul(relevance) },
    usage: { input_tokens: 300, output_tokens: 3 }, request_id: "test-request", request_hash: "test-hash" };
}
function newsPage(id: string, changes: { title?: string; published?: string; checked?: string | null; status?: string } = {}): Awaited<ReturnType<typeof stories>> {
  const article = { id: "1", title: changes.title ?? "NVIDIA schedules revenue guidance update", source: "Example publisher",
    published_at: changes.published ?? new Date(now - 60_000).toISOString(), first_indexed_at: new Date(now).toISOString(), url: "https://example.com/report" };
  return { beat_id: id, ticker: "NVDA", label: "NVIDIA", asset: "equity", generated_at: new Date(now).toISOString(),
    freshness: { status: changes.status ?? "fresh", last_success_at: changes.checked === undefined ? new Date(now - 60_000).toISOString() : changes.checked },
    window_hours: 24, articles_read: 1, coverage_truncated: false, grouping: "conservative-headline-v1", order: "headline_relevance_v1", story_count: 1,
    stories_scanned: 1, stories: [storyView({ lead: article.title, articles: [article], sources: [article.source], source_count: 1, first_seen: article.published_at, last_seen: article.published_at })] };
}
const deps = { now: () => now, configured: () => true, readStories: async (id: string) => newsPage(id), evaluate: async () => model() };

test("predictions require bounded binary resolution criteria and a finite horizon", async () => {
  for (const input of [{}, { ...request, horizon_hours: 0 }, { ...request, horizon_hours: 721 }, { ...request, resolution: { yes: "same outcome", no: "same outcome" } }, { ...request, extra: true }]) {
    await assert.rejects(predictQuestion(input, deps), (e: unknown) => e instanceof NewsError && e.status === 400);
  }
  for (const example of predictionExamples) assert.ok(PredictionRequestSchema.safeParse(example.request).success);
});

test("ambiguous and unknown identities never send data to Jev", async () => {
  const forbidden = async () => { throw new Error("must not run"); };
  for (const input of [{ ...request, beat_ids: undefined, question: "Will SUI announce a new product during the forecast window?" },
    { ...request, beat_ids: ["b_000000000000"] }]) {
    const result = await predictQuestion(input, { ...deps, readStories: forbidden, evaluate: forbidden });
    assert.equal(result.status, "needs_clarification"); assert.equal(result.estimate, null);
  }
});

test("missing credentials return configuration status before database or model work", async () => {
  const result = await predictQuestion(request, { ...deps, configured: () => false, readStories: async () => { throw new Error("must not run"); } });
  assert.equal(result.status, "not_configured"); assert.equal(result.estimate, null);
});

test("stale, missing, future, old and unrelated headlines cannot produce a model request", async () => {
  for (const changes of [{ status: "stale" }, { checked: null }, { checked: "2026-11-20T00:00:00Z" },
    { checked: "2026-12-01T00:00:00Z" }, { published: "invalid" }, { published: "2026-12-01T00:00:00Z" },
    { published: "2026-11-28T00:00:00Z" }, { title: "Apple announces an iPhone update" }]) {
    let calls = 0;
    const result = await predictQuestion(request, { ...deps, readStories: async id => newsPage(id, changes), evaluate: async () => { calls++; return model(); } });
    assert.equal(result.status, "insufficient_evidence"); assert.equal(result.estimate, null); assert.equal(calls, 0);
  }
});

test("multi-asset requests require fresh evidence for every asset", async () => {
  let calls = 0;
  const result = await predictQuestion({ ...request, beat_ids: [nvidia.beat_id, apple.beat_id] }, { ...deps,
    readStories: async id => { if (id === apple.beat_id) throw new Error("database offline"); return newsPage(id); },
    evaluate: async () => { calls++; return model(); } });
  assert.equal(result.status, "insufficient_evidence"); assert.equal(result.evidence.length, 1); assert.equal(calls, 0);
});

test("one typed request shares the sourced snapshot and publishes uncertainty", async () => {
  let calls = 0;
  const result = await predictQuestion(request, { ...deps, evaluate: async payload => {
    calls++;
    const sent = payload as { state: { evidence: unknown[]; window: { ends_at: string } }; questions: Record<string, { type: string }> };
    assert.equal(sent.state.evidence.length, 1);
    assert.equal(sent.state.window.ends_at, "2026-12-30T15:00:00.000Z");
    assert.deepEqual(Object.keys(sent.questions).sort(), ["binary_question", "event", "relevant_evidence"]);
    assert.ok(Object.values(sent.questions).every(q => q.type === "noul"));
    return model(0.51);
  } });
  assert.equal(calls, 1); assert.equal(result.status, "evaluated");
  assert.deepEqual(result.estimate, { probability_yes: 0.51, probability_no: 0.49, assessment: "uncertain" });
  assert.equal(result.evidence[0]!.url, "https://example.com/report");
  assert.equal(result.probability_kind, "unvalidated_model_estimate");
});

test("eligibility gates cover low and uncertain judgments without publishing an estimate", async () => {
  for (const [binary, relevance, status] of [[0.2, 0.99, "needs_clarification"], [0.5, 0.99, "needs_clarification"],
    [0.99, 0.2, "insufficient_evidence"], [0.99, 0.5, "insufficient_evidence"]] as const) {
    const result = await predictQuestion(request, { ...deps, evaluate: async () => model(0.99, binary, relevance) });
    assert.equal(result.status, status); assert.equal(result.estimate, null);
  }
  for (const [p, assessment] of [[0, "likely_no"], [0.3, "likely_no"], [0.7, "likely_yes"], [1, "likely_yes"]] as const) {
    const result = await predictQuestion(request, { ...deps, evaluate: async () => model(p) });
    assert.equal(result.estimate!.assessment, assessment);
  }
});

test("provider failures propagate as errors, never negative predictions", async () => {
  await assert.rejects(predictQuestion(request, { ...deps, evaluate: async () => { throw new NewsError("prediction_provider_error", "failed", 503); } }),
    (e: unknown) => e instanceof NewsError && e.code === "prediction_provider_error");
});

test("Jev HTTP contract uses server auth, validates probabilities and never exposes provider error bodies", async () => {
  const previous = process.env.TYPESAFE_API_KEY;
  process.env.TYPESAFE_API_KEY = "test-only-credential";
  try {
    const payload = { model: "jev-1.14.0", state: {}, questions: {} };
    const result = await askJev(payload, async (url, init) => {
      assert.equal(url, "https://api.typesafe.ai/v1/systemone");
      assert.equal((init!.headers as Record<string, string>).Authorization, "Bearer test-only-credential");
      assert.equal(init!.body, JSON.stringify(payload)); assert.equal(init!.redirect, "error");
      return Response.json(model(), { headers: { "x-request-id": "provider-request" } });
    });
    assert.equal(result.request_id, "provider-request");
    assert.equal(result.request_hash, createHash("sha256").update(JSON.stringify(payload)).digest("hex"));
    for (const value of [-1, 1.1, "0.9", null]) {
      const invalid = model();
      const raw = JSON.parse(JSON.stringify(invalid)); raw.answers.event.noul = value;
      await assert.rejects(askJev(payload, async () => Response.json(raw)), (e: unknown) => e instanceof NewsError && e.status === 502);
    }
    await assert.rejects(askJev(payload, async () => new Response("private payload test-only-credential", { status: 401 })),
      (e: unknown) => e instanceof NewsError && !e.message.includes("private") && !e.message.includes("credential"));
    await assert.rejects(askJev(payload, async () => new Response("rate limit", { status: 429 })),
      (e: unknown) => e instanceof NewsError && e.code === "prediction_provider_rate_limited");
    await assert.rejects(askJev(payload, async () => { throw new DOMException("deadline", "TimeoutError"); }),
      (e: unknown) => e instanceof NewsError && e.code === "prediction_provider_unavailable");
  } finally {
    if (previous === undefined) delete process.env.TYPESAFE_API_KEY; else process.env.TYPESAFE_API_KEY = previous;
  }
});

test("REST discovery provides unevaluated examples and rejects malformed or oversized POST bodies", async () => {
  const discovery = await app.request("/v2/predictions");
  assert.equal(discovery.status, 200); assert.equal(discovery.headers.get("cache-control"), "no-store");
  const body = await discovery.json() as { examples: Array<{ status: string; estimate?: unknown }> };
  assert.equal(body.examples.length, 3);
  assert.ok(body.examples.every(e => e.status === "not_evaluated" && e.estimate === undefined));
  for (const raw of ["not json", "{}", JSON.stringify({ ...request, horizon_hours: -1 })]) {
    const invalid = await app.request("/v2/predictions", { method: "POST", body: raw });
    assert.equal(invalid.status, 400); assert.equal(invalid.headers.get("cache-control"), "no-store");
  }
  const oversized = await app.request("/v2/predictions", { method: "POST", body: "x".repeat(8193) });
  assert.equal(oversized.status, 413);
});
