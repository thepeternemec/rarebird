import { requestsResearchEvidence, type ResearchResponse } from "@rarebird/contracts";
/** Human-readable MCP content. Structured results stay available for programmatic consumers. */
export function researchAnswerText(result: ResearchResponse): string {
  const answer = result.answer?.answer ?? result.message ?? "I could not prepare an answer from the available information.";
  if (!requestsResearchEvidence(result.question)) return answer;
  const ids = new Set(result.answer?.reasoning.flatMap(r => r.evidence_ids) ?? []);
  const sources = result.evidence.filter(e => ids.size ? ids.has(e.id) : e.freshness === "fresh").slice(0,8);
  return answer + (sources.length ? "\n\nSupporting evidence:\n" + sources.map(e => `- ${e.text} — ${e.source} (${e.observed_at}) ${e.url}`).join("\n") : "\n\nNo supporting source is available for this answer.");
}
