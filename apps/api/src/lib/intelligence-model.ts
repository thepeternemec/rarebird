import type { IntelligenceEvidence, IntelligenceSignal } from "@rarebird/contracts";
import { inspectIntelligence } from "./intelligence-core.js";

export const INTELLIGENCE_MODEL = "retired";
export const INTELLIGENCE_GENERATION_VERSION = "legacy-generation-retired";

const object = (properties: Record<string, unknown>) => ({ type: "object", properties, required: Object.keys(properties), additionalProperties: false });
const choice = (...values: string[]) => ({ type: "string", enum: values });
const prose = { type: "string", minLength: 1, maxLength: 180 };
const id = { type: "string", minLength: 1, maxLength: 80 };
const list = (items: unknown, maxItems = 1) => ({ type: "array", items, minItems: 1, maxItems });
/** Bind generation choices to current source metadata; validation remains authoritative. */
export function intelligenceOutputSchema(evidence: IntelligenceEvidence[], previousIds?: string[]) {
  const ids = evidence.map(report => report.id);
  const citation = { ...id, ...(ids.length ? { enum: ids } : {}) };
  return object({
  events: { type: "array", maxItems: 1, items: object({
    existing_event_id: { type: ["string", "null"], maxLength: 100, ...(previousIds ? { enum: [...previousIds, null] } : {}) },
    change_kind: choice("new", "update", "evidence_only"),
    category: choice("guidance", "earnings", "regulation", "legal", "deal", "product", "operations", "security", "leadership", "financing", "macro", "other"),
    event_state: choice("reported", "planned", "alleged", "denied", "disputed"),
    evidence_ids: list(citation, 5), affected_entities: list({ type: "string", minLength: 1, maxLength: 100 }, 5),
    attention: choice("watch", "review", "priority"), attention_reason: prose, change_reason: prose,
    implications: list(object({ hypothesis: prose, mechanism: { ...prose, maxLength: 240 }, watch_for: prose, evidence_ids: list(citation, 5) })),
    unknowns: list(prose), next_checks: list(prose),
    market_assessment: object({
      channel: choice("revenue", "demand", "margins", "supply", "capital_cost", "liquidity", "adoption", "policy", "security", "none", "unclear"),
      direction: choice("supportive", "adverse", "mixed", "unclear"), materiality: choice("low", "medium", "high", "unknown"),
      horizon: choice("hours", "days", "weeks", "unspecified"),
      market_relevance: prose, why_it_may_not_move: prose, invalidation: prose,
      trigger: object({ condition: prose, status: choice("reported", "not_observed", "contradicted"),
        report_id: { type: ["string", "null"], maxLength: 80, ...(ids.length ? { enum: [...ids, null] } : {}) }, headline_quote: { type: ["string", "null"], maxLength: 240 } }),
    }),
  }) },
});
}
export const INTELLIGENCE_OUTPUT_SCHEMA = intelligenceOutputSchema([]);

/** Normalize formatting only; never truncate, repair citations or invent facts. */
function singleLine(value: unknown): unknown {
  if (typeof value === "string") return value.replace(/\s+/g, " ").trim();
  if (Array.isArray(value)) return value.map(singleLine);
  if (value && typeof value === "object") return Object.fromEntries(Object.entries(value).map(([key, item]) => [key, singleLine(item)]));
  return value;
}

/** Prior memory is context, never an additional source whitelist. */
export function intelligenceInput(evidence: IntelligenceEvidence[], previous: IntelligenceSignal[], asset: { label: string; ticker: string }) {
  const ids = new Set(evidence.map(report => report.id));
  const tokens = (text: string) => new Set(text.toLowerCase().match(/[\p{L}\p{N}]{4,}/gu) ?? []);
  const currentWords = tokens(evidence.map(report => report.title).join(" "));
  const rank = (signal: IntelligenceSignal) => signal.evidence.filter(report => ids.has(report.id)).length * 100 + [...tokens(signal.what_changed)].filter(word => currentWords.has(word)).length;
  const selected = [...previous].sort((a, b) => rank(b) - rank(a) || b.updated_at.localeCompare(a.updated_at)).slice(0, 4);
  return { asset, reports: evidence.map(({ id, title, source, published_at }) => ({ id, title, source, published_at, headline_figures: (title.match(/\d+(?:[.,]\d+)*/g) ?? []) as string[] })),
    previous_events: selected.map(signal => ({
      id: signal.id, category: signal.category, event_state: signal.event_state, what_changed: signal.what_changed,
      affected_entities: signal.affected_entities, already_seen_report_ids: signal.evidence.filter(report => ids.has(report.id)).map(report => report.id),
      implication: signal.implications[0] ? { hypothesis: signal.implications[0].hypothesis, mechanism: signal.implications[0].mechanism } : null,
      market_assessment: signal.market_assessment ? { channel: signal.market_assessment.channel, direction: signal.market_assessment.direction,
        materiality: signal.market_assessment.materiality, trigger: { condition: signal.market_assessment.trigger.condition, status: signal.market_assessment.trigger.status } } : null,
    })) };
}

export function parseIntelligenceResult(body: unknown, evidence: IntelligenceEvidence[], previous: IntelligenceSignal[]) {
  const choice = body && typeof body === "object" && "choices" in body && Array.isArray(body.choices) ? body.choices[0] : undefined;
  if (choice?.finish_reason === "length") throw new Error("invalid_analysis_truncated");
  const content = choice?.message?.content;
  if (typeof content !== "string" || !content) throw new Error("invalid_analysis_empty");
  let value: unknown;
  try { value = JSON.parse(content.trim().replace(/^\x60\x60\x60(?:json)?\s*|\s*\x60\x60\x60$/g, "")); }
  catch { throw new Error("invalid_analysis_json"); }
  if (value && typeof value === "object" && "events" in value && Array.isArray(value.events) && value.events.length > 1) throw new Error("invalid_analysis_batch_limit");
  const result = inspectIntelligence(singleLine(value), evidence, previous);
  if (!result.events) throw new Error("invalid_analysis_" + result.error, { cause: result.feedback });
  if (result.events.length > 1) throw new Error("invalid_analysis_batch_limit");
  if (result.events.some(event => !event.market_assessment)) throw new Error("invalid_analysis_missing_context");
  return result.events;
}

/** A rejected generation gets one correction within the same overall time budget.
 * Both attempts must pass the complete source-grounding validator; nothing is truncated into validity.
 */
/** Historical validators remain for audit data; the old model cannot run. */
export async function generateIntelligence(_evidence: IntelligenceEvidence[], _previous: IntelligenceSignal[], _asset: { label: string; ticker: string }, _oidcToken?: string | null): Promise<ReturnType<typeof parseIntelligenceResult>> {
  throw new Error("legacy_model_retired");
}
