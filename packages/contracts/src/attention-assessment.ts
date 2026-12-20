import { z } from "zod";
import { StockAttentionEvidenceSchema } from "./stock-attention.js";
import { AttentionAssetSchema } from "./stock-attention.js";

const time = z.string().datetime();
const finite = z.number().finite();
const probability = finite.min(0).max(1);
export const AttentionMarketObservationSchema = z.object({
  id: z.string(), observed_at: time, window_start: time, window_end: time, known_at: time, expires_at: time,
  source: z.string(), source_url: z.string(), scope: z.string(), direction: z.enum(["up", "down", "flat"]),
  return_percent: finite.nullable(), relative_return_percent: finite.nullable(), residual_z: finite.nullable(),
  relative_volume: finite.nonnegative().nullable(), volatility_ratio: finite.nonnegative().nullable(), spread_bps: finite.nonnegative().nullable(),
  context_24h_return_percent: finite.nullable().optional(),
  acceleration_percent: finite.nullable().optional(),
  unusual: z.boolean(), detector: z.string(), baseline_status: z.enum(["ready", "insufficient"]), reasons: z.array(z.string()),
});
export const AttentionNewsObservationSchema = z.object({
  report_id: z.string(), event_id: z.string().optional(), title: z.string(), url: z.string(), source: z.string(), published_at: time, known_at: time.nullable(),
  identity: probability, relevance: probability, novelty: probability, materiality: probability,
  cluster_reports: z.number().int().positive(),
  model: z.string().optional(), request_hash: z.string().optional(), scored_at: time.optional(),
});
export const EmergingEvidenceSchema = z.object({
  report_id: z.string().max(200), event_id: z.string().max(200).nullable(), title: z.string().max(500),
  source: z.string().max(120), url: z.string().url().max(1000), published_at: time, known_at: time.nullable(),
  excerpt: z.string().max(2400).nullable(), source_kind: z.enum(["primary", "secondary", "unknown"]),
});
export const EmergingContextSchema = z.object({
  report: EmergingEvidenceSchema,
  earlier_reports: z.array(EmergingEvidenceSchema).max(6),
  prior_coverage: z.enum(["supplied", "missing", "truncated"]),
  expectations: z.array(z.object({ id: z.string().max(100), text: z.string().max(1200), source_url: z.string().url().max(1000), known_at: time })).max(4),
  milestones: z.array(z.object({ id: z.string().max(100), text: z.string().max(500), source_url: z.string().url().max(1000), known_at: time, scheduled_at: time.nullable() })).max(6),
});
export const EmergingEventSchema = z.object({
  event_key: z.string().max(240), report_id: z.string().max(200),
  status: z.enum(["emerging", "developing", "insufficient_evidence"]),
  new_information: probability.nullable(), changed_expectations: probability.nullable(), materiality: finite.min(0).max(4).nullable(),
  evidence_support: probability.nullable(), mechanism: z.enum(["revenue", "costs", "financing", "regulation", "token_supply_demand", "security", "unknown"]),
  checkpoint_id: z.string().nullable(), checkpoint: z.string().nullable(),
  qualifies: z.boolean(), substantive_update: z.boolean(),
  market_response: z.enum(["no_significant_response_observed", "reaction_underway", "unknown"]),
  response_scope: z.string(), significance: z.string(),
  source_kind: z.enum(["primary", "secondary", "unknown"]),
  latency: z.object({ publication_to_collection_ms: finite.nonnegative().nullable(), collection_to_assessment_ms: finite.nonnegative().nullable(), publication_to_assessment_ms: finite.nonnegative() }),
  context: EmergingContextSchema, limitations: z.array(z.string()),
});
export type EmergingContext = z.infer<typeof EmergingContextSchema>;
export type EmergingEvent = z.infer<typeof EmergingEventSchema>;
export type EmergingEvidence = z.infer<typeof EmergingEvidenceSchema>;
export const AttentionCandidateSchema = z.object({
  beat_id: z.string(), ticker: z.string(), label: z.string(), asset: AttentionAssetSchema,
  market: AttentionMarketObservationSchema.nullable(), news: z.array(AttentionNewsObservationSchema), news_coverage: z.string(),
  emerging_context: EmergingContextSchema.optional(),
});
export const AttentionJevScoresSchema = z.object({
  meaningful: probability.nullable(), current_attention: probability.nullable(), news_significance: probability.nullable(),
  market_support: probability.nullable(), contradiction: probability.nullable(),
});
const minutePrices = z.object({
  source: z.literal("hyperliquid_perp"), from: time, through: time,
  count: z.number().int().min(2).max(61), range_percent: finite.nonnegative().lt(.5),
}).refine(p => Date.parse(p.from) % 60_000 === 0 &&
  Date.parse(p.through) - Date.parse(p.from) === (p.count - 1) * 60_000);

/** A measured price window alone never confirms an odds reaction. */
export const PriceWatchSchema = z.object({ minute_prices: minutePrices, valid_until: time });
export type PriceWatch = z.infer<typeof PriceWatchSchema>;

/** Sparse quotes straddling a specific report. Never substitute these for minute closes or odds. */
export const SampleWatchSchema = z.object({
  beat_id: z.string(), source: z.enum(["alpaca_iex", "alpaca_sip", "coingecko"]),
  observations: z.array(time).min(2).max(8),
  range_percent: finite.nonnegative().lt(.5), valid_until: time,
}).refine(w => w.observations.every((stamp, i, times) => {
  if (!i) return true;
  const gap = Date.parse(stamp) - Date.parse(times[i - 1]!);
  return gap > 0 && gap <= 720_000;
}));
export type SampleWatch = z.infer<typeof SampleWatchSchema>;

/** Latest verified pair of an asset price and same-contract odds around publication. */
export const EarlyPairingSchema = z.object({
  venues: z.array(z.enum(["polymarket", "hyperliquid"])).min(1).max(2),
  observed_at: time, valid_until: time,
  // Optional independent trade range. Odds retain their own sampling cadence.
  minute_prices: minutePrices.optional(),
});
export type EarlyPairing = z.infer<typeof EarlyPairingSchema>;

/** A read-time discovery label, scoped to a single saved report and asset. */
export const DevelopmentSchema = z.object({
  pairing: EarlyPairingSchema.optional(),
  price_watch: PriceWatchSchema.optional(),
  sample_watch: SampleWatchSchema.optional(),
  report_id: z.string(), published_at: time, valid_until: time,
  phase: z.enum(["developing", "follow_up", "moving"]),
  prior_report_id: z.string().nullable(), next_check: z.string().max(200),
  priority: finite.min(0).max(100),
});
export type Development = z.infer<typeof DevelopmentSchema>;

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
  development: DevelopmentSchema.optional(),
  emerging: EmergingEventSchema.optional(),
  limitations: z.array(z.string()),
});
export const AttentionAssessmentQuerySchema = z.object({
  asset: AttentionAssetSchema.optional(), beat_id: z.string().regex(/^b_[0-9a-f]{12}$/).optional(), limit: z.coerce.number().int().min(1).max(50).default(20),
}).strict();
export const AttentionNewsDiscoverySchema = z.object({
  development: DevelopmentSchema.optional(),
  beat_id: z.string(), ticker: z.string(), label: z.string(), asset: AttentionAssetSchema,
  report: StockAttentionEvidenceSchema, known_at: time.nullable(), expires_at: time,
  priority: finite.min(0).max(100), score_kind: z.literal("heuristic_evidence_priority_not_probability"),
});
export type AttentionNewsDiscovery = z.infer<typeof AttentionNewsDiscoverySchema>;
/** Saved observations for the workspace. These are independent of Jev ranking and news coverage. */
export const AttentionMovementSchema = z.object({
  beat_id: z.string().regex(/^b_[0-9a-f]{12}$/), ticker: z.string(), asset: AttentionAssetSchema,
  window_start: time, window_end: time, expires_at: time, source: z.string(),
  return_percent: finite, relative_return_percent: finite.nullable(),
}).refine(row => {
  const end = Date.parse(row.window_end), span = end - Date.parse(row.window_start);
  return end < Date.parse(row.expires_at) && ((span >= 600_000 && span <= 1_200_000) || (row.asset === "crypto" && span === 3_600_000));
});
export type AttentionMovement = z.infer<typeof AttentionMovementSchema>;
export const SessionMoveSchema = z.object({
  beat_id: z.string().regex(/^b_[0-9a-f]{12}$/), ticker: z.string(), observed_at: time, return_percent: finite,
});
export type SessionMove = z.infer<typeof SessionMoveSchema>;
export const AttentionAssessmentFeedResponseSchema = z.object({
  status: z.enum(["ready", "partial", "empty", "unavailable"]), generated_at: time, valid_until: time,
  policy: z.literal("combined-asset-attention"), version: z.literal("1"), ranking: z.array(AttentionAssessmentSchema),
  news_discoveries: z.array(AttentionNewsDiscoverySchema).max(20).optional(),
  // v2 workspace only. Rank the short windows and the one-hour fallback independently.
  movements: z.array(AttentionMovementSchema).max(36).optional(),
  // Only for the equity desk. These prior-close returns can outlive an intraday observation.
  session_moves: z.array(SessionMoveSchema).max(30).optional(),
  coverage: z.object({
    candidate_assets: z.number().int().nonnegative(), evaluated_assets: z.number().int().nonnegative(),
    market_assets: z.number().int().nonnegative(), news_assets: z.number().int().nonnegative(),
    excluded_assets: z.number().int().nonnegative(), truncated: z.boolean(),
    news_requests: z.number().int().nonnegative().optional(), news_succeeded: z.number().int().nonnegative().optional(),
    pending_mappings: z.number().int().nonnegative().optional(),
    reserved_unscored: z.number().int().nonnegative().optional(),
    eligible_discoveries: z.number().int().nonnegative().optional(),
    matching_status: z.enum(["ready", "partial", "disabled", "stale", "unavailable"]).optional(),
    worker_status: z.string(), worker_last_success_at: time.nullable(), notes: z.array(z.string()).optional(),
  }), limitations: z.array(z.string()),
  evaluation: z.object({
    tracking_started_at: time.nullable(), retention_days: z.literal(7),
    scope: z.literal("all_assets").optional(), as_of: time.optional(),
    entries: z.number().int().nonnegative(), qualifying: z.number().int().nonnegative(), nonqualifying: z.number().int().nonnegative(),
    outcomes: z.object({ observed: z.number().int().nonnegative(), pending: z.number().int().nonnegative(), missing: z.number().int().nonnegative() }),
    qualified_outcomes: z.object({ observed: z.number().int().nonnegative(), pending: z.number().int().nonnegative(), missing: z.number().int().nonnegative() }).optional(),
    ranking_comparison: z.object({ top_n: z.literal(3), scope: z.literal("same_evaluated_batch"), paired_entries: z.number().int().nonnegative(), censored_entries: z.number().int().nonnegative(), mean_lead_time_ms: finite.nullable() }).optional(),
    false_alert_reviews: z.object({ reviewed: z.number().int().nonnegative(), false_alerts: z.number().int().nonnegative(), unreviewed: z.number().int().nonnegative() }).optional(),
    baseline_comparison: z.literal("prospective_same_candidate_set"),
  }).optional(),
});
export type AttentionMarketObservation = z.infer<typeof AttentionMarketObservationSchema>;
export type AttentionNewsObservation = z.infer<typeof AttentionNewsObservationSchema>;
export type AttentionCandidate = z.infer<typeof AttentionCandidateSchema>;
export type AttentionJevScores = z.infer<typeof AttentionJevScoresSchema>;
export type AttentionAssessment = z.infer<typeof AttentionAssessmentSchema>;
export type AttentionAssessmentQuery = z.infer<typeof AttentionAssessmentQuerySchema>;
export type AttentionAssessmentFeedResponse = z.infer<typeof AttentionAssessmentFeedResponseSchema>;

/** A broad discovery request never guesses a ticker from ordinary words like "hot". */
export function developmentScope(query: string): "all" | "equity" | "crypto" | null {
  const text = query.toLowerCase().trim().replace(/[’']/g, "").replace(/[?!.,]+$/, "").replace(/\s+/g, " ");
  const match = /^(?:(?:whats|what is|what is currently) (?:developing|hot|new|heating up|emerging)|(?:show (?:me )?)?(?:developing|emerging|fresh) (?:signals|stories|events))(?: (?:in|for) (crypto|stocks|equities|the markets))?(?: right now| now| today)?$/.exec(text);
  return !match ? null : match[1] === "crypto" ? "crypto" : match[1] === "stocks" || match[1] === "equities" ? "equity" : "all";
}
