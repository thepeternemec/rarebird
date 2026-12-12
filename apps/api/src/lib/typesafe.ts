import { createHash, randomUUID } from "node:crypto";
import { isDeepStrictEqual } from "node:util";
import { withTypeSafeUsageDeadline, type TypeSafeUsageLedger, type TypeSafeUsageScope, type TypeSafeUsageCompletion } from "./typesafe-usage.js";
import { z } from "zod";
import { env } from "./env.js";
import { NewsError } from "./env.js";
import { consistentRoundedProbabilities } from "./typesafe-probabilities.js";

export const TYPESAFE_MODEL = "jev-1.14.0";
export const typesafeConfigured = () => Boolean(env("TYPESAFE_API_KEY")?.trim());
// Official wire reference: https://docs.typesafe.ai/api/system-one.md
// Choice criteria are named options; Score criteria are ordered, zero-indexed levels.
export type TypeSafeDescription = string | object;
export type TypeSafeNoulQuestion = { type: "noul"; instructions: unknown; criteria: { true: string; false: string } };
export type TypeSafeScoreQuestion = { type: "score"; instructions: TypeSafeDescription | null; criteria: TypeSafeDescription[] };
export type TypeSafeChoiceQuestion = { type: "choice"; instructions: TypeSafeDescription | null; criteria: Record<string, TypeSafeDescription | null> };
export type TypeSafeQuestion = TypeSafeNoulQuestion | TypeSafeScoreQuestion | TypeSafeChoiceQuestion;
const probability = z.number().finite().min(0).max(1);
const description = z.union([z.string(), z.record(z.unknown()), z.array(z.unknown())]);
const noul = z.object({ type: z.literal("noul"), noul: probability }).strict();
const score = z.object({ type: z.literal("score"), score: z.number().finite().nonnegative(), confidence: probability,
  legend: z.record(description), probabilities: z.record(probability) }).strict();
const choice = z.object({ type: z.literal("choice"), choice: z.string(), confidence: probability, probabilities: z.record(probability) }).strict();
export type TypeSafeNoulAnswer = z.infer<typeof noul>;
export type TypeSafeScoreAnswer = z.infer<typeof score>;
export type TypeSafeChoiceAnswer = z.infer<typeof choice>;
export type TypeSafeAnswer = TypeSafeNoulAnswer | TypeSafeScoreAnswer | TypeSafeChoiceAnswer;
const responseSchema = z.object({ model: z.string().min(1).max(200), answers: z.record(z.discriminatedUnion("type", [noul, score, choice])),
  usage: z.object({ input_tokens: z.number().int().nonnegative().max(Number.MAX_SAFE_INTEGER), output_tokens: z.number().int().nonnegative().max(Number.MAX_SAFE_INTEGER) }) });
export type TypeSafeTypedResult = z.infer<typeof responseSchema> & { request_id: string | null; request_hash: string; cached: boolean };
// Keep the original Noul-only surface for existing callers and their injected evaluators.
export type TypeSafeResult = Omit<TypeSafeTypedResult, "answers"> & { answers: Record<string, TypeSafeNoulAnswer> };
export type TypeSafeInput = { model: string; state: object; questions: Record<string, TypeSafeNoulQuestion> };
export type TypeSafeTypedInput = { model: string; state: object; questions: Record<string, TypeSafeQuestion> };
const questionSchema = z.discriminatedUnion("type", [
  z.object({ type: z.literal("noul"), instructions: description.nullable(), criteria: z.object({ true: z.string(), false: z.string() }).strict() }).strict(),
  z.object({ type: z.literal("score"), instructions: description.nullable(), criteria: z.array(description).min(1).max(10) }).strict(),
  z.object({ type: z.literal("choice"), instructions: description.nullable(), criteria: z.record(description.nullable()).refine(value => Object.keys(value).length >= 1 && Object.keys(value).length <= 255) }).strict(),
]);
const inputSchema = z.object({ model: z.string().min(1).max(200), state: z.union([z.record(z.unknown()), z.array(z.unknown())]), questions: z.record(questionSchema) }).strict();
const cache = new Map<string, { expires: number; task: Promise<TypeSafeTypedResult> }>();

const sameKeys = (left: object, right: object) => isDeepStrictEqual(Object.keys(left).sort(), Object.keys(right).sort());
function matchesQuestion(answer: TypeSafeAnswer, question: TypeSafeQuestion): boolean {
  if (answer.type !== question.type) return false;
  if (answer.type === "noul" || question.type === "noul") return true;
  const levels = question.type === "score" ? Object.fromEntries(question.criteria.map((value, index) => [String(index), value])) : question.criteria;
  if (!sameKeys(answer.probabilities, levels)) return false;
  const probabilities = Object.values(answer.probabilities);
  if (answer.type === "choice") return consistentRoundedProbabilities(probabilities) && Object.hasOwn(levels, answer.choice)
    && answer.probabilities[answer.choice]! >= Math.max(...probabilities);
  if (question.type !== "score" || answer.score > question.criteria.length - 1 || !isDeepStrictEqual(answer.legend, levels)) return false;
  // Explicit index order: object member order is not the order of the requested rubric.
  return consistentRoundedProbabilities(question.criteria.map((_, index) => answer.probabilities[String(index)]!), answer.score);
}

/** JSON.parse silently overwrites duplicate object members. Reject them before accepting answers,
 * including escaped spellings of the same key (e.g. q and \\u0071). Input is already valid JSON. */
function hasDuplicateMembers(text: string): boolean {
  const stack: Array<{ keys?: Set<string>; key: boolean }> = [];
  const tokens = /"(?:[^"\\]|\\.)*"|[{}\[\],:]|[^\s{}\[\],:]+/g;
  for (const match of text.matchAll(tokens)) {
    const token = match[0];
    const frame = stack.at(-1);
    if (token === "{") stack.push({ keys: new Set(), key: true });
    else if (token === "[") stack.push({ key: false });
    else if (token === "}" || token === "]") stack.pop();
    else if (token === ":" && frame) frame.key = false;
    else if (token === "," && frame?.keys) frame.key = true;
    else if (token.startsWith('"') && frame?.keys && frame.key) {
      const key = JSON.parse(token) as string;
      if (frame.keys.has(key)) return true;
      frame.keys.add(key);
    }
  }
  return false;
}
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
 * bypass cache unless a test ledger is supplied. Cache hits do not create provider attempts.
 */
export async function evaluateTypeSafe(input: TypeSafeInput, fetcher: typeof fetch = fetch, context: TypeSafeContext = {}): Promise<TypeSafeResult> {
  // The same validator checks every answer against its requested type, so this wrapper
  // retains the original Noul-only return type without widening legacy consumers.
  return await evaluateTypeSafeTyped(input, fetcher, context) as TypeSafeResult;
}

export async function evaluateTypeSafeTyped(input: TypeSafeTypedInput, fetcher: typeof fetch = fetch, context: TypeSafeContext = {}): Promise<TypeSafeTypedResult> {
  const key = env("TYPESAFE_API_KEY")?.trim();
  if (!key) throw new NewsError("typesafe_not_configured", "The operator must configure TYPESAFE_API_KEY on the server.", 503);
  let body: string;
  try { body = JSON.stringify(input); }
  catch { throw new NewsError("typesafe_invalid_input", "TypeSafe requires a valid JSON evaluation.", 400); }
  if (!body || Buffer.byteLength(body) > 128_000)
    throw new NewsError("evaluation_too_large", "This evaluation exceeds the bounded headline batch.", 400);
  // Snapshot public input before the first await: ledger, HTTP, hash and validation
  // must describe exactly the same evaluation even if a caller mutates its object.
  const snapshot = JSON.parse(body) as TypeSafeTypedInput;
  const count = snapshot?.questions && typeof snapshot.questions === "object" ? Object.keys(snapshot.questions).length : 0;
  if (!count || count > 100)
    throw new NewsError("evaluation_too_large", "This evaluation exceeds the bounded headline batch.", 400);
  if (!inputSchema.safeParse(snapshot).success)
    throw new NewsError("typesafe_invalid_input", "TypeSafe questions must use valid requested types and criteria.", 400);
  input = snapshot;
  const hash = createHash("sha256").update(body).digest("hex");
  // Injected transports deliberately bypass shared runtime cache in tests.
  const stored = fetcher === fetch ? cache.get(hash) : undefined;
  if (stored && stored.expires > Date.now()) return { ...await stored.task, cached: true };
  if (inFlight >= 2) throw new NewsError("typesafe_busy", "Two evaluations are already running. Try again shortly.", 503);
  const ledger = context.ledger;
  if (!ledger && fetcher === fetch) throw new NewsError("typesafe_usage_unavailable", "A durable evaluation reservation is required; no provider request was sent.", 503);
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
      try { const text = await response.text(); if (Buffer.byteLength(text) > 128_000) throw 0; raw = JSON.parse(text); if (hasDuplicateMembers(text)) throw 0; }
      catch { throw new NewsError("typesafe_invalid_response", "TypeSafe returned an unreadable response.", 502); }
      const parsed = responseSchema.safeParse(raw);
      if (!parsed.success || !sameKeys(parsed.data.answers, input.questions)
        // Zod records omit prototype-special keys; never let that erase an extra wire answer/option.
        || !isDeepStrictEqual(parsed.data.answers, (raw as { answers: unknown }).answers)
        || !Object.entries(parsed.data.answers).every(([id, answer]) => matchesQuestion(answer, input.questions[id]!)))
        throw new NewsError("typesafe_invalid_response", "TypeSafe did not return a valid answer for every requested judgment.", 502);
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
