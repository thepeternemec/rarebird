import { z } from "zod";
import type { Asset } from "./beats.js";

export const ASSET_ENGINE_VERSION = "typesafe-asset-v1" as const;
export const AssetThresholdsSchema = z.object({
  identity: z.number().finite().min(0.5).max(1).default(0.85),
  relevance: z.number().finite().min(0.5).max(1).default(0.7),
  review: z.number().finite().min(0).max(1).default(0.5),
}).strict().refine(t => t.review <= Math.min(t.identity, t.relevance), "Review must not exceed the acceptance thresholds.");
export type AssetThresholds = z.infer<typeof AssetThresholdsSchema>;
export const DEFAULT_ASSET_THRESHOLDS: AssetThresholds = { identity: 0.85, relevance: 0.7, review: 0.5 };
export const AssetEngineRequestSchema = z.object({
  beat_id: z.string().regex(/^b_[0-9a-f]{12}$/),
  limit: z.number().int().min(1).max(50).default(24),
  before_id: z.string().regex(/^[1-9][0-9]{0,18}$/).refine(value => /^[1-9][0-9]{0,18}$/.test(value) && BigInt(value) <= 9223372036854775807n).optional(),
  thresholds: AssetThresholdsSchema.default(DEFAULT_ASSET_THRESHOLDS),
}).strict();
export type AssetEngineRequest = z.infer<typeof AssetEngineRequestSchema>;
export type AssetRoute = "accepted" | "review" | "excluded";

/** Jev supplies independent judgments; routing stays explicit and adjustable in code. */
export function routeAssetHeadline(identity: number, relevance: number, thresholds: AssetThresholds): AssetRoute {
  if (identity >= thresholds.identity && relevance >= thresholds.relevance) return "accepted";
  if (identity >= thresholds.review && relevance >= thresholds.review) return "review";
  return "excluded";
}
export interface AssetHeadline {
  id: string; title: string; source: string; url: string; published_at: string; first_indexed_at: string;
}
export interface AssetJudgment extends AssetHeadline {
  identity_probability: number; relevance_probability: number; route: AssetRoute;
}
export interface AssetEngineResponse {
  version: typeof ASSET_ENGINE_VERSION;
  status: "not_evaluated" | "evaluated" | "not_configured" | "no_evidence" | "stale_feed";
  asset: { beat_id: string; label: string; ticker: string; asset: Asset };
  generated_at: string;
  thresholds: AssetThresholds;
  feed: { status: "fresh" | "stale" | "unavailable"; last_success_at: string | null; window_hours: 12 | 24; records_read: number; has_more: boolean; next_before_id: string | null };
  market: { provider: "alpaca" | "coingecko" | null; instrument: string | null; status: "fresh" | "stale" | "unavailable" | "unsupported"; price_usd: number | null; observed_at: string | null; source_url: string | null };
  headlines: AssetHeadline[];
  judgments: AssetJudgment[];
  model: string | null; request_id: string | null; request_hash: string | null;
  usage: { input_tokens: number; output_tokens: number } | null;
  cached: boolean;
  message: string | null;
  limitations: string[];
}
