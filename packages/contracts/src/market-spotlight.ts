import { z } from "zod";
import { AttentionAssetSchema, StockAttentionEvidenceSchema, StockAttentionResponseSchema } from "./stock-attention.js";
const time = z.string().datetime();
const finite = z.number().finite();
export const MarketSpotlightQuerySchema = z.object({ asset: AttentionAssetSchema.default("equity"), limit: z.coerce.number().int().min(1).max(10).default(5) }).strict();
export const SpotlightMoverSchema = z.object({
  rank: z.number().int().positive(), beat_id: z.string(), ticker: z.string(), label: z.string(),
  direction: z.enum(["gainer", "loser"]), score: finite.min(0).max(100),
  price_usd: finite.positive(), price_observed_at: time, price_kind: z.enum(["midpoint","trade","minute_close","daily_close","provider_reference"]), observed_at: time, source: z.string(), source_url: z.string(),
  horizon: z.enum(["5m", "1h", "24h", "prior_close"]), change_percent: finite,
  context_horizon: z.enum(["24h", "prior_close"]), context_change_percent: finite.nullable(), context_observed_at: time.nullable(),
  market_strength: finite.min(0).max(1), news_score: finite.min(0).max(100).nullable(), directional_support: finite.min(0).max(1).nullable(),
  interpretation: z.enum(["move_with_reporting", "unexplained_move"]), evidence: z.array(StockAttentionEvidenceSchema).max(3),
});
export const MarketSpotlightResponseSchema = z.object({
  method: z.literal("market-spotlight-v1"), asset: AttentionAssetSchema,
  status: z.enum(["ready", "partial", "empty", "unavailable"]), generated_at: time, valid_until: time,
  primary_horizon: z.enum(["5m", "1h", "24h", "prior_close"]),
  gainers: z.array(SpotlightMoverSchema).max(10), losers: z.array(SpotlightMoverSchema).max(10),
  news_watch: StockAttentionResponseSchema.shape.ranking,
  coverage: z.object({ market_scope: z.string(), market_candidates: z.number().int().nonnegative(), eligible_movers: z.number().int().nonnegative(), stale_or_invalid: z.number().int().nonnegative(), unmatched_assets: z.number().int().nonnegative(),
    short_term_candidates: z.number().int().nonnegative(), price_scale_percent: finite.positive(), normalization: z.enum(["covered_median", "fixed_floor"]), news_status: StockAttentionResponseSchema.shape.status, news_coverage: StockAttentionResponseSchema.shape.coverage }),
  limitations: z.array(z.string()),
});
export type SpotlightMover = z.infer<typeof SpotlightMoverSchema>;
export type MarketSpotlightResponse = z.infer<typeof MarketSpotlightResponseSchema>;
