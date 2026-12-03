import { z } from "zod";

export const EVENT_FLOW_VERSION = "typesafe-events-v1" as const;
const probability = z.number().finite().min(0).max(1).nullable();
const timestamp = z.string().datetime().nullable();
const provenance = { model: z.string().nullable(), request_hash: z.string().nullable(), scored_at: timestamp };
export const EventTopicSchema = z.object({
  beat_id: z.string(), label: z.string(), ticker: z.string(), asset: z.string(),
  identity_probability: probability, relevance_probability: probability,
  novelty_probability: probability, materiality_probability: probability,
  positive_development_probability: probability.optional(), negative_development_probability: probability.optional(),
  status: z.enum(["scored", "pending", "failed"]), ...provenance,
  market: z.object({ provider: z.string().nullable(), instrument: z.string().nullable(),
    status: z.enum(["fresh", "stale", "unavailable", "unsupported"]), price_usd: z.number().finite().positive().nullable(),
    observed_at: timestamp, source_url: z.string().nullable() }).nullable(),
});
export const EventReportSchema = z.object({
  report_id: z.string(), title: z.string(), url: z.string(), source: z.string(),
  published_at: timestamp, first_seen_at: z.string().datetime(), topics: z.array(EventTopicSchema),
});
export const EventRelationshipSchema = z.object({
  left_report_id: z.string(), right_report_id: z.string(),
  same_event_probability: probability, duplicate_probability: probability,
  status: z.enum(["scored", "pending", "failed"]), ...provenance,
});
export const TypeSafeDailyUsageSchema = z.object({
  scope: z.literal("rarebird_typesafe_calls"), timezone: z.literal("UTC"),
  tracking_started_at: timestamp, pricing_source: z.literal("https://docs.typesafe.ai/models"),
  pricing_checked_at: z.string().regex(/^\d{4}-\d{2}-\d{2}$/), status: z.enum(["available", "unavailable"]),
  days: z.array(z.object({
    day: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
    requests: z.number().int().nonnegative(), succeeded: z.number().int().nonnegative(),
    failed: z.number().int().nonnegative(), pending: z.number().int().nonnegative(),
    manual_requests: z.number().int().nonnegative(), event_requests: z.number().int().nonnegative(),
    input_tokens: z.number().int().nonnegative(), output_tokens: z.number().int().nonnegative(),
    estimated_cost_usd: z.number().finite().nonnegative().nullable(), unknown_cost_requests: z.number().int().nonnegative(),
  })).max(14),
});
export type TypeSafeDailyUsage = z.infer<typeof TypeSafeDailyUsageSchema>;
export const EventFlowResponseSchema = z.object({
  usage: TypeSafeDailyUsageSchema.optional(),
  status: z.enum(["ready", "partial", "pending", "not_configured", "unavailable"]),
  generated_at: z.string().datetime(),
  events: z.array(z.object({
    event_id: z.string(), version: z.number().int().positive(), title: z.string(),
    first_recorded_at: z.string().datetime(), updated_at: z.string().datetime(),
    status: z.enum(["scored", "pending", "failed", "stale"]),
    reports: z.array(EventReportSchema), relationships: z.array(EventRelationshipSchema),
  })),
  coverage: z.object({
    events_returned: z.number().int(), reports_returned: z.number().int(), scored_mappings: z.number().int(),
    pending_mappings: z.number().int(), failed_mappings: z.number().int(),
    scope: z.literal("persisted_bounded_candidates"), latest_source_at: timestamp,
    queued_reports: z.number().int().nonnegative().optional(), queued_jobs: z.number().int().nonnegative().optional(),
    source_cursor: z.string().nullable().optional(),
  }),
  processing: z.object({
    enabled: z.boolean(), status: z.enum(["idle", "running", "disabled", "budget_exhausted", "failed"]),
    last_run_at: timestamp, last_success_at: timestamp, model: z.string().nullable(),
    method: z.literal("typesafe_semantic_probabilities"), daily_question_cap: z.number().int().nullable(),
    questions_reserved_today: z.number().int().nullable(), reason: z.string().nullable(),
    daily_usd_cap: z.number().finite().positive().nullable().optional(),
  }),
  pagination: z.object({ limit: z.number().int(), has_more: z.boolean(), next_before: z.string().nullable() }),
  limitations: z.array(z.string()),
});
export type EventFlowResponse = z.infer<typeof EventFlowResponseSchema>;
export type EventReport = z.infer<typeof EventReportSchema>;
export type EventRelationship = z.infer<typeof EventRelationshipSchema>;
export const EventFlowQuerySchema = z.object({
  beat_id: z.string().regex(/^b_[0-9a-f]{12}$/).optional(),
  limit: z.coerce.number().int().min(1).max(50).default(20),
  before: z.string().regex(/^[1-9][0-9]{0,18}$/).refine(v => /^[1-9][0-9]{0,18}$/.test(v) && BigInt(v) <= 9223372036854775807n).optional(),
}).strict();
