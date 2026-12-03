import { z } from "zod";

const unit = z.number().finite().min(0).max(1);
const count = z.number().int().nonnegative();
const time = z.string().datetime();
/** Attention runs per asset class because identity and materiality mean different things. */
export const AttentionAssetSchema = z.enum(["equity", "crypto"]);
export const StockAttentionQuerySchema = z.object({
  asset: AttentionAssetSchema.default("equity"),
  window_hours: z.coerce.number().int().min(4).max(24).optional(),
  limit: z.coerce.number().int().min(1).max(50).default(10),
}).strict();
export const StockAttentionEvidenceSchema = z.object({
  report_id: z.string(), title: z.string(), url: z.string(), source: z.string(), published_at: time,
  identity: unit, relevance: unit, novelty: unit, materiality: unit,
  product: unit, recency_weight: unit, contribution: unit, cluster_reports: count,
  positive_development_probability: unit.nullable().optional(), negative_development_probability: unit.nullable().optional(),
  model: z.string(), request_hash: z.string(), scored_at: time,
});
export const StockAttentionResponseSchema = z.object({
  status: z.enum(["ready", "partial", "empty", "unavailable"]),
  asset: AttentionAssetSchema, gates: z.object({ identity: unit, relevance: unit }),
  generated_at: time, valid_until: time, method: z.enum(["asset-attention-v1", "asset-attention-v2"]),
  window: z.object({ start: time, end: time, hours: z.number().int().min(4).max(24), clock: z.literal("published_at") }),
  ranking: z.array(z.object({
    rank: z.number().int().positive(), beat_id: z.string(), ticker: z.string(), label: z.string(),
    score: z.number().finite().min(0).max(100), eligible_reports: count, evidence_clusters: count,
    suppressed_reports: count, contributing_clusters: count, source_count: count,
    latest_source_at: time, evidence: z.array(StockAttentionEvidenceSchema).max(3),
  })),
  coverage: z.object({
    catalog_assets: count, feed_rows_in_window: count, feed_rows_ahead_of_cursor: count, mapping_candidates: count, complete_mappings: count,
    pending_mappings: count, failed_mappings: count, incomplete_mappings: count, excluded_mappings: count,
    pending_comparisons: count, failed_comparisons: count, grouping_truncated: z.boolean(),
    eligible_mappings: count, ranked_stocks: count, returned_stocks: count,
    mapping_limit: count, truncated: z.boolean(), worker_last_success_at: time.nullable(),
    worker_status: z.string(), worker_fresh: z.boolean(), latest_source_at: time.nullable(),
  }),
  limitations: z.array(z.string()),
});
export type StockAttentionResponse = z.infer<typeof StockAttentionResponseSchema>;
export type StockAttentionEvidence = z.infer<typeof StockAttentionEvidenceSchema>;
