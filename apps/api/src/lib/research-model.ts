import type { ResearchAnswer, ResearchEvidence } from "@rarebird/contracts";
/** Generated research is retired; source evidence remains available. */
export async function reasonAboutQuestion(_input: { question: string; intent: string; context: string; assets: unknown[]; evidence: ResearchEvidence[]; limitations: string[] },
  _oidcToken?: string | null, _request: typeof fetch = fetch, onFailure?: (reason: string) => void): Promise<ResearchAnswer | null> {
  onFailure?.("legacy_model_retired");
  return null;
}
