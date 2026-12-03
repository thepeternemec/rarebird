import { z } from "zod";
import { AttentionAssetSchema } from "./stock-attention.js";

const time = z.string().datetime();
const finite = z.number().finite();
const probability = finite.min(0).max(1);
export const AttentionMarketObservationSchema = z.object({
  id: z.string(), observed_at: time, window_start: time, window_end: time, known_at: time, expires_at: time,
  source: z.string(), source_url: z.string(), scope: z.string(), direction: z.enum(["up", "down", "flat"]),
  return_percent: finite.nullable(), relative_return_percent: finite.nullable(), residual_z: finite.nullable(),
  relative_volume: finite.nonnegative().nullable(), volatility_ratio: finite.nonnegative().nullable(), spread_bps: finite.nonnegative().nullable(),
  acceleration_percent: finite.nullable().optional(),
  unusual: z.boolean(), detector: z.string(), baseline_status: z.enum(["ready", "insufficient"]), reasons: z.array(z.string()),
});
export const AttentionNewsObservationSchema = z.object({
  report_id: z.string(), event_id: z.string().optional(), title: z.string(), url: z.string(), source: z.string(), published_at: time, known_at: time.nullable(),
  identity: probability, relevance: probability, novelty: probability, materiality: probability,
  cluster_reports: z.number().int().positive(),
});
export const AttentionCandidateSchema = z.object({
  beat_id: z.string(), ticker: z.string(), label: z.string(), asset: AttentionAssetSchema,
  market: AttentionMarketObservationSchema.nullable(), news: z.array(AttentionNewsObservationSchema), news_coverage: z.string(),
});
export const AttentionJevScoresSchema = z.object({
  meaningful: probability.nullable(), current_attention: probability.nullable(), news_significance: probability.nullable(),
  market_support: probability.nullable(), contradiction: probability.nullable(),
});
export const AttentionAssessmentSchema = z.object({
  policy: z.literal("combined-asset-attention"), version: z.literal("1"), id: z.string(),
  beat_id: z.string(), ticker: z.string(), label: z.string(), asset: AttentionAssetSchema,
  attention_score: finite.min(0).max(100), score_kind: z.literal("heuristic_attention_not_probability"),
  lead_report_id: z.string().nullable().optional(),
  what_changed: z.string(), why_now: z.string(), invalidation: z.string(),
  finding: z.enum(["news_supported_move", "unexplained_move", "news_without_response", "conflicting_evidence", "news_only", "market_watch"]),
  created_at: time, evaluated_at: time, expires_at: time, input_hash: z.string(),
  market: AttentionMarketObservationSchema.nullable(), news: z.array(AttentionNewsObservationSchema), news_coverage: z.string(),
  jev: z.object({ scores: AttentionJevScoresSchema, model: z.string(), request_hash: z.string(), request_id: z.string().nullable() }),
  discovery: z.object({
    tracked_since: time, changed_at: time, reason: z.enum(["first_observed", "new_reporting", "market_change"]),
    report_keys: z.array(z.string()).max(64), anchor: AttentionMarketObservationSchema.nullable(),
  }).optional(),
  discovery_priority: finite.min(0).max(100).optional(),
  limitations: z.array(z.string()),
});
export const AttentionAssessmentQuerySchema = z.object({
  asset: AttentionAssetSchema.optional(), beat_id: z.string().regex(/^b_[0-9a-f]{12}$/).optional(), limit: z.coerce.number().int().min(1).max(50).default(20),
}).strict();
export const AttentionAssessmentFeedResponseSchema = z.object({
  status: z.enum(["ready", "partial", "empty", "unavailable"]), generated_at: time, valid_until: time,
  policy: z.literal("combined-asset-attention"), version: z.literal("1"), ranking: z.array(AttentionAssessmentSchema),
  coverage: z.object({
    candidate_assets: z.number().int().nonnegative(), evaluated_assets: z.number().int().nonnegative(),
    market_assets: z.number().int().nonnegative(), news_assets: z.number().int().nonnegative(),
    excluded_assets: z.number().int().nonnegative(), truncated: z.boolean(),
    worker_status: z.string(), worker_last_success_at: time.nullable(), notes: z.array(z.string()).optional(),
  }), limitations: z.array(z.string()),
});
export type AttentionMarketObservation = z.infer<typeof AttentionMarketObservationSchema>;
export type AttentionNewsObservation = z.infer<typeof AttentionNewsObservationSchema>;
export type AttentionCandidate = z.infer<typeof AttentionCandidateSchema>;
export type AttentionJevScores = z.infer<typeof AttentionJevScoresSchema>;
export type AttentionAssessment = z.infer<typeof AttentionAssessmentSchema>;
export type AttentionAssessmentQuery = z.infer<typeof AttentionAssessmentQuerySchema>;
export type AttentionAssessmentFeedResponse = z.infer<typeof AttentionAssessmentFeedResponseSchema>;
