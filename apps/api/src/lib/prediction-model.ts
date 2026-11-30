import { createHash } from "node:crypto";
import { z } from "zod";
import { env } from "@rarebird/db";
import { NewsError } from "./news.js";
import { PREDICTION_POLICY } from "./prediction-policy.js";

const probability = z.number().finite().min(0).max(1);
const answer = z.object({ type: z.literal("noul"), noul: probability });
const ResponseSchema = z.object({
  model: z.string().min(1),
  answers: z.object({ event: answer, binary_question: answer, relevant_evidence: answer }),
  usage: z.object({ input_tokens: z.number().int().nonnegative(), output_tokens: z.number().int().nonnegative() }),
});
export type JevResponse = z.infer<typeof ResponseSchema> & { request_id: string | null; request_hash: string };
export const predictionConfigured = () => !!env("TYPESAFE_API_KEY")?.trim();

/** Direct documented HTTP API: no SDK runtime upgrade or text parsing required. */
export async function askJev(payload: object, fetcher: typeof fetch = fetch): Promise<JevResponse> {
  const apiKey = env("TYPESAFE_API_KEY")?.trim();
  if (!apiKey) throw new NewsError("prediction_not_configured", "Set the server-side TYPESAFE_API_KEY to enable Jev.", 503);
  const body = JSON.stringify(payload);
  const requestHash = createHash("sha256").update(body).digest("hex");
  let response: Response;
  try {
    response = await fetcher("https://api.typesafe.ai/v1/systemone", {
      method: "POST", headers: { Authorization: `Bearer ${apiKey}`, "Content-Type": "application/json" },
      body, signal: AbortSignal.timeout(PREDICTION_POLICY.timeout_ms), redirect: "error",
    });
  } catch {
    throw new NewsError("prediction_provider_unavailable", "Jev could not be reached within the request deadline.", 503);
  }
  if (!response.ok) {
    // Provider error bodies can contain submitted content; never echo them or credentials.
    throw new NewsError(response.status === 429 ? "prediction_provider_rate_limited" : "prediction_provider_error",
      response.status === 429 ? "Jev is rate limited. Try again later." : "Jev rejected the prediction request. Check server configuration.", 503);
  }
  let raw: unknown;
  try { raw = await response.json(); } catch { throw new NewsError("prediction_invalid_response", "Jev returned an unreadable response.", 502); }
  const parsed = ResponseSchema.safeParse(raw);
  if (!parsed.success) throw new NewsError("prediction_invalid_response", "Jev returned invalid typed probabilities.", 502);
  return { ...parsed.data, request_id: response.headers.get("x-request-id"), request_hash: requestHash };
}
