import { createHash, randomUUID } from "node:crypto";
import { createTypeSafeUsageLedger, withTypeSafeUsageDeadline, type TypeSafeUsageLedger, type TypeSafeUsageScope, type TypeSafeUsageCompletion } from "./typesafe-usage.js";
import { z } from "zod";
import { env } from "@rarebird/db";
import { NewsError } from "./news.js";

export const TYPESAFE_MODEL = "jev-1.14.0";
export const typesafeConfigured = () => Boolean(env("TYPESAFE_API_KEY")?.trim());
const noul = z.object({ type: z.literal("noul"), noul: z.number().finite().min(0).max(1) });
const responseSchema = z.object({ model: z.string().min(1).max(200), answers: z.record(noul),
  usage: z.object({ input_tokens: z.number().int().nonnegative().max(Number.MAX_SAFE_INTEGER), output_tokens: z.number().int().nonnegative().max(Number.MAX_SAFE_INTEGER) }) });
export type TypeSafeResult = z.infer<typeof responseSchema> & { request_id: string | null; request_hash: string; cached: boolean };
type Noul = { type: "noul"; instructions: unknown; criteria: { true: string; false: string } };
export type TypeSafeInput = { model: string; state: object; questions: Record<string, Noul> };
const cache = new Map<string, { expires: number; task: Promise<TypeSafeResult> }>();
let inFlight = 0;

export function typeSafeAssetIds(state: unknown): string[] {
  const ids = new Set<string>();
  const walk = (value: unknown) => {
    if (!value || typeof value !== "object") return;
    for (const [key, item] of Object.entries(value)) {
      if (key === "beat_id" && typeof item === "string" && /^b_[0-9a-f]{12}$/.test(item)) ids.add(item);
      else if (item && typeof item === "object") walk(item);
    }
  };
  walk(state); return [...ids];
}
export type TypeSafeContext = { scope?: TypeSafeUsageScope; ledger?: TypeSafeUsageLedger; group_id?: string; asset_ids?: string[] };

/** Only this adapter may call the decision provider. Credentials never enter state or logs.
 * Every real transport requires a durable pending ledger row before HTTP. Injected transports
 * bypass DB/cache unless a test ledger is supplied. Cache hits do not create provider attempts.
 */
export async function evaluateTypeSafe(input: TypeSafeInput, fetcher: typeof fetch = fetch, context: TypeSafeContext = {}): Promise<TypeSafeResult> {
  const key = env("TYPESAFE_API_KEY")?.trim();
  if (!key) throw new NewsError("typesafe_not_configured", "The operator must configure TYPESAFE_API_KEY on the server.", 503);
  const body = JSON.stringify(input);
  if (Buffer.byteLength(body) > 128_000 || !Object.keys(input.questions).length || Object.keys(input.questions).length > 100)
    throw new NewsError("evaluation_too_large", "This evaluation exceeds the bounded headline batch.", 400);
  const hash = createHash("sha256").update(body).digest("hex");
  // Injected transports deliberately bypass shared runtime cache in tests.
  const stored = fetcher === fetch ? cache.get(hash) : undefined;
  if (stored && stored.expires > Date.now()) return { ...await stored.task, cached: true };
  if (inFlight >= 2) throw new NewsError("typesafe_busy", "Two evaluations are already running. Try again shortly.", 503);
  const ledger = context.ledger ?? (fetcher === fetch ? createTypeSafeUsageLedger() : undefined);
  const attemptId = randomUUID();
  const complete = async (completion: TypeSafeUsageCompletion) => {
    if (!ledger) return;
    try { await withTypeSafeUsageDeadline(() => ledger.complete(attemptId, completion)); }
    catch {
      // The previously committed pending row remains visible as unknown charge, even if
      // failure accounting itself fails. Never log provider errors, bodies or credentials.
      console.warn("TypeSafe usage completion unavailable; durable attempt remains unresolved.");
    }
  };
  const task = (async () => {
    inFlight++;
    let recorded = false;
    try {
      if (ledger) {
        try { await withTypeSafeUsageDeadline(() => ledger.start({ attempt_id: attemptId, scope: context.scope ?? "manual", request: { input, request_hash: hash, asset_ids: [...new Set([...typeSafeAssetIds(input.state), ...(context.asset_ids ?? [])])], group_id: context.group_id } })); recorded = true; }
        catch { throw new NewsError("typesafe_usage_unavailable", "TypeSafe usage accounting is unavailable; no provider request was sent.", 503); }
      }
      let response: Response;
      try {
        response = await fetcher("https://api.typesafe.ai/v1/systemone", {
          method: "POST", headers: { Authorization: `Bearer ${key}`, "Content-Type": "application/json" },
          body, signal: AbortSignal.timeout(20_000), redirect: "error",
        });
      } catch { throw new NewsError("typesafe_unavailable", "TypeSafe could not be reached within the request deadline.", 503); }
      if (!response.ok) throw new NewsError(response.status === 429 ? "typesafe_rate_limited" : "typesafe_provider_error",
        response.status === 429 ? "TypeSafe is rate limited. Try again later." : "TypeSafe rejected the request. Check server configuration.", 503);
      let raw: unknown;
      try { const text = await response.text(); if (Buffer.byteLength(text) > 128_000) throw 0; raw = JSON.parse(text); }
      catch { throw new NewsError("typesafe_invalid_response", "TypeSafe returned an unreadable response.", 502); }
      const parsed = responseSchema.safeParse(raw);
      const expected = Object.keys(input.questions).sort();
      if (!parsed.success || JSON.stringify(Object.keys(parsed.data.answers).sort()) !== JSON.stringify(expected))
        throw new NewsError("typesafe_invalid_response", "TypeSafe did not return a valid probability for every requested judgment.", 502);
      await complete({ status: "succeeded", model: parsed.data.model, ...parsed.data.usage, output: parsed.data, request_id: response.headers.get("x-request-id") });
      return { ...parsed.data, request_id: response.headers.get("x-request-id"), request_hash: hash, cached: false };
    } catch (error) {
      if (recorded) await complete({ status: "failed", failure_code: error instanceof NewsError ? error.code : "typesafe_provider_error" });
      throw error;
    } finally { inFlight--; }
  })();
  if (fetcher === fetch) {
    cache.set(hash, { expires: Date.now() + 300_000, task });
    if (cache.size > 64) cache.delete(cache.keys().next().value!);
  }
  try { return await task; } catch (error) { if (cache.get(hash)?.task === task) cache.delete(hash); throw error; }
}
