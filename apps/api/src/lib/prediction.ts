import { PredictionRequestSchema, type PredictionResponse, type Beat, type ResearchEvidence, SEED_BEATS } from "@rarebird/contracts";
import { env } from "@rarebird/db";
import { NewsError, stories } from "./news.js";
import { assetView, qualifiesReport, resolveResearchAssets } from "./research-core.js";
import { askJev, predictionConfigured } from "./prediction-model.js";
import { predictionAssessment, predictionQuestions, PREDICTION_POLICY } from "./prediction-policy.js";

type PredictionDependencies = {
  now: () => number;
  configured: () => boolean;
  readStories: typeof stories;
  evaluate: typeof askJev;
};
const defaults: PredictionDependencies = { now: Date.now, configured: predictionConfigured, readStories: stories, evaluate: askJev };

/** Read existing collected headlines only; no ingestion or other model generation. */
async function collectEvidence(asset: Beat, now: number, read: typeof stories) {
  const page = await read(asset.beat_id, 40, 200);
  const checked = Date.parse(page.freshness.last_success_at ?? "");
  const fresh = page.freshness.status === "fresh" && Number.isFinite(checked) && checked <= now
    && now - checked <= asset.freshness_slo_minutes * 60_000;
  const evidence: ResearchEvidence[] = page.stories.flatMap(story => {
    const r = story.lead_article;
    const time = Date.parse(r.published_at);
    if (!fresh || !Number.isFinite(time) || time > now || now - time > 24 * 3600_000 || !qualifiesReport(r.title, asset)) return [];
    // A bounded title is required; never silently cut off a claim mid-sentence.
    if (r.title.length > 1200 || r.source.length > 200 || r.url.length > 2048) return [];
    return [{ id: `news:${asset.beat_id}:${r.id}`, beat_id: asset.beat_id, kind: "report" as const,
      text: r.title, source: r.source, url: r.url, observed_at: r.published_at, freshness: "fresh" as const }];
  }).slice(0, PREDICTION_POLICY.maximum_reports_per_asset);
  return { evidence, truncated: page.coverage_truncated || page.stories.length > evidence.length };
}

export async function predictQuestion(raw: unknown, overrides: Partial<PredictionDependencies> = {}): Promise<PredictionResponse> {
  const parsed = PredictionRequestSchema.safeParse(raw);
  if (!parsed.success) throw new NewsError("invalid_request", "Provide a 10–600 character binary question, horizon_hours (1–720), distinct resolution.yes/no criteria, and optionally up to three beat_ids.", 400);
  const input = parsed.data;
  const deps = { ...defaults, ...overrides };
  const now = deps.now();
  const resolved = resolveResearchAssets(input.question, input.beat_ids);
  const result: PredictionResponse = {
    version: "jev-prediction-v1", status: "needs_clarification", question: input.question, horizon_hours: input.horizon_hours,
    generated_at: new Date(now).toISOString(), resolves_at: new Date(now + input.horizon_hours * 3600_000).toISOString(),
    resolution: input.resolution, probability_kind: "unvalidated_model_estimate", estimate: null, model: null,
    request_id: null, request_hash: null, judgments: null, usage: null,
    assets: resolved.assets.map(assetView), candidates: resolved.candidates, evidence: [], message: resolved.issue,
    limitations: ["Jev estimates are experimental model judgments; future-event accuracy has not been validated for this feed.",
      "Evidence is a bounded latest-day headline snapshot, not full articles, complete market data or independent verification.",
      "Source links identify the evidence supplied, not proof of a future outcome. Outcomes are not automatically resolved or backtested."],
  };
  if (resolved.issue) return result;
  if (!deps.configured()) { result.status = "not_configured"; result.message = "The operator must configure the server-side TYPESAFE_API_KEY before predictions can run."; return result; }
  const gathered = await Promise.allSettled(resolved.assets.map(asset => collectEvidence(asset, now, deps.readStories)));
  for (const [index, item] of gathered.entries()) {
    if (item.status === "fulfilled") {
      result.evidence.push(...item.value.evidence);
      if (item.value.truncated) result.limitations.push(`Evidence for ${resolved.assets[index]!.ticker} is filtered or truncated.`);
    } else result.limitations.push(`News could not be read for ${resolved.assets[index]!.ticker}.`);
  }
  // Every requested asset needs current evidence, including comparisons.
  if (resolved.assets.some(asset => !result.evidence.some(e => e.beat_id === asset.beat_id))) {
    result.status = "insufficient_evidence"; result.message = "Fresh asset-qualified headlines are missing for at least one requested asset. No model estimate was requested."; return result;
  }
  const model = env("TYPESAFE_MODEL")?.trim() || PREDICTION_POLICY.model;
  const payload = { model, state: { forecast: { question: input.question, resolution: input.resolution },
    window: { starts_at: result.generated_at, ends_at: result.resolves_at, horizon_hours: input.horizon_hours },
    assets: result.assets, evidence: result.evidence, limitations: result.limitations }, questions: predictionQuestions(input) };
  const response = await deps.evaluate(payload);
  result.model = response.model; result.usage = response.usage; result.request_id = response.request_id; result.request_hash = response.request_hash;
  result.judgments = { binary_question: response.answers.binary_question.noul, relevant_evidence: response.answers.relevant_evidence.noul };
  if (result.judgments.binary_question < PREDICTION_POLICY.binary) {
    result.status = "needs_clarification"; result.message = "Use a single observable future event with distinct yes/no resolution criteria and a deadline matching horizon_hours."; return result;
  }
  if (result.judgments.relevant_evidence < PREDICTION_POLICY.evidence) {
    result.status = "insufficient_evidence"; result.message = "The supplied headlines do not clearly bear on this event. No event estimate is published."; return result;
  }
  const probability = response.answers.event.noul;
  result.status = "evaluated";
  result.estimate = { probability_yes: probability, probability_no: 1 - probability, assessment: predictionAssessment(probability) };
  return result;
}

/** Requests only: no invented probabilities and no model calls on GET. */
export const predictionExamples = [
  { ticker: "NVDA", question: "Will NVIDIA announce an increase in its revenue guidance during the forecast window?", horizon_hours: 720,
    resolution: { yes: "NVIDIA publicly raises its revenue guidance during the forecast window.", no: "No public increase in NVIDIA revenue guidance is announced by the deadline." } },
  { ticker: "AAPL", question: "Will Apple announce a new share repurchase authorization during the forecast window?", horizon_hours: 720,
    resolution: { yes: "Apple publicly announces a new share repurchase authorization during the forecast window.", no: "Apple makes no such announcement before the forecast deadline." } },
  { ticker: "BTC", question: "Will a US regulator announce approval of a new Bitcoin ETF during the forecast window?", horizon_hours: 168,
    resolution: { yes: "A US regulator publicly approves a new Bitcoin ETF during the forecast window.", no: "No such approval is announced by a US regulator before the deadline." } },
].map(({ ticker, ...request }) => ({ status: "not_evaluated" as const, request: { ...request,
  beat_ids: [SEED_BEATS.find(asset => asset.ticker === ticker && (ticker === "BTC" ? asset.asset === "crypto" : asset.asset !== "crypto"))!.beat_id] } }));
