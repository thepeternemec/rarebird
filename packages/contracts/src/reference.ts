import { z } from "zod";
import { AssetSchema } from "./beats.js";

/**
 * Reference quotes for the non-equity/non-crypto asset classes (indices,
 * commodities, bonds/rates and ETFs). These are indicative, possibly delayed
 * readings from a public quote source, not real-time execution prices.
 */
export const ReferenceQuoteSchema = z.object({
  /** Catalog ticker, so a quote can be joined to a beat. */
  ticker: z.string(),
  asset: AssetSchema,
  name: z.string(),
  price: z.number(),
  change_percent: z.number().nullable(),
  currency: z.string(),
  market_time: z.string(),
  indicative: z.literal(true),
});
export type ReferenceQuote = z.infer<typeof ReferenceQuoteSchema>;

export const ReferenceQuotesResponseSchema = z.object({
  source: z.string(),
  fetched_at: z.string(),
  ttl_seconds: z.number().int().positive(),
  quotes: z.array(ReferenceQuoteSchema),
  failed: z.array(z.object({ ticker: z.string(), error: z.string() })),
});
export type ReferenceQuotesResponse = z.infer<typeof ReferenceQuotesResponseSchema>;
