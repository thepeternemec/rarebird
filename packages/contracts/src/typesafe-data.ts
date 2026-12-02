import { z } from "zod";
export const TypeSafeRecordSchema = z.object({
  id: z.string(), capture: z.enum(["full", "legacy"]), scope: z.enum(["events", "manual"]),
  status: z.enum(["pending", "succeeded", "failed", "interrupted"]),
  started_at: z.string().datetime(), completed_at: z.string().datetime().nullable(),
  model: z.string().nullable(), requested_model: z.string().nullable(), request_hash: z.string().nullable(), request_id: z.string().nullable(),
  asset_ids: z.array(z.string()), question_count: z.number().int().nonnegative().nullable(),
  input_tokens: z.number().nullable(), output_tokens: z.number().nullable(), failure_code: z.string().nullable(),
  input: z.unknown().nullable(), output: z.unknown().nullable(),
  stored_judgments: z.array(z.object({
    job_id: z.string(), kind: z.enum(["mapping", "pair"]), status: z.string(), beat_id: z.string().nullable(),
    left: z.object({ report_id: z.string(), title: z.string(), source: z.string(), url: z.string(), published_at: z.string().nullable() }),
    right: z.object({ report_id: z.string(), title: z.string(), source: z.string(), url: z.string(), published_at: z.string().nullable() }).nullable(),
    probability_1: z.number().nullable(), probability_2: z.number().nullable(), market: z.unknown().nullable(),
    scored_at: z.string().nullable(), model: z.string().nullable(), request_id: z.string().nullable(), request_hash: z.string().nullable(),
  })),
});
export type TypeSafeRecord = z.infer<typeof TypeSafeRecordSchema>;
export const TypeSafeDataResponseSchema = z.object({
  status: z.enum(["ready", "unavailable"]), generated_at: z.string().datetime(), records: z.array(TypeSafeRecordSchema),
  pagination: z.object({ has_more: z.boolean(), next_before: z.string().nullable() }),
  limitations: z.array(z.string()),
});
export type TypeSafeDataResponse = z.infer<typeof TypeSafeDataResponseSchema>;
