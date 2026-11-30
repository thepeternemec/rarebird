import { z } from "zod";
import type { ResearchEvidence } from "./research.js";

export const PredictionRequestSchema = z.object({
  question: z.string().trim().min(10).max(600),
  beat_ids: z.array(z.string().regex(/^b_[0-9a-f]{12}$/)).min(1).max(3).optional(),
  horizon_hours: z.number().int().min(1).max(720),
  resolution: z.object({
    yes: z.string().trim().min(10).max(500),
    no: z.string().trim().min(10).max(500),
  }).strict().refine(value => value.yes.toLowerCase() !== value.no.toLowerCase(), "Use distinct outcomes."),
}).strict();
export type PredictionRequest = z.infer<typeof PredictionRequestSchema>;
export interface PredictionResponse {
  version: "jev-prediction-v1";
  status: "evaluated" | "needs_clarification" | "insufficient_evidence" | "not_configured";
  question: string;
  generated_at: string;
  resolves_at: string;
  horizon_hours: number;
  resolution: PredictionRequest["resolution"];
  probability_kind: "unvalidated_model_estimate";
  estimate: { probability_yes: number; probability_no: number; assessment: "likely_yes" | "likely_no" | "uncertain" } | null;
  model: string | null;
  request_id: string | null;
  request_hash: string | null;
  judgments: { binary_question: number; relevant_evidence: number } | null;
  usage: { input_tokens: number; output_tokens: number } | null;
  assets: Array<{ beat_id: string; ticker: string; label: string; asset: string }>;
  candidates: Array<{ beat_id: string; ticker: string; label: string; asset: string }>;
  evidence: ResearchEvidence[];
  message: string | null;
  limitations: string[];
}
