import type { ResearchAnswer, ResearchEvidence } from "@rarebird/contracts";
import { validateResearchAnswer } from "./research-core.js";

/**
 * The answer is composed from TypeSafe (Jev) judgments, not written by another model.
 *
 * Jev's question types are Choice, Score, Noul and Box: it classifies and scores,
 * it does not write prose. So the explanation is assembled from the judgments the
 * pipeline already paid for — identity, relevance, novelty and materiality — plus
 * the attributed headline itself. That keeps one metered provider, removes the
 * need for a second credit balance, and makes every sentence traceable to a
 * stored judgment instead of a paragraph nobody can audit.
 *
 * Every generated field avoids digits and URLs of its own: the only figures that
 * can appear are those already inside a quoted headline, which the grounding
 * validator checks against the cited evidence.
 */

export type ResearchModelInput = {
  question: string; intent: string; context: string; assets: unknown[];
  evidence: ResearchEvidence[]; limitations: string[];
};

const citable = (item: ResearchEvidence) => !/[<>]|https?:\/\/|www\./i.test(item.text);
const fresh = (item: ResearchEvidence, now: number) =>
  item.freshness === "fresh" && Number.isFinite(Date.parse(item.observed_at)) && Date.parse(item.observed_at) <= now;

/** Strength of a mapped headline: the same four Jev factors the event flow uses. */
export function judgmentStrength(item: ResearchEvidence): number {
  const j = item.judgments;
  if (!j || j.identity == null || j.relevance == null) return 0;
  if (!(j.identity >= 0.75) || !(j.relevance >= 0.6)) return 0;
  return j.identity * j.relevance * (j.novelty ?? 1) * (j.materiality ?? 1);
}

/** Judgments become plain words: the numbers stay in the evidence panel, not the prose. */
const read = (value: number | null | undefined, high: string, middle: string, low: string) =>
  value == null ? middle : value >= 0.85 ? high : value >= 0.6 ? middle : low;

const assetLabel = (item: ResearchEvidence, assets: unknown[]): string => {
  for (const asset of assets) {
    const row = asset as { beat_id?: string; label?: string; ticker?: string };
    if (row.beat_id && row.beat_id === item.beat_id) return row.label ?? row.ticker ?? "this asset";
  }
  return "this asset";
};

/**
 * Deterministic composition. Returns null when there is nothing fresh, citable and
 * actually judged — an unfounded paragraph is worse than an honest gap.
 */
export function composeResearchAnswer(input: ResearchModelInput, now = Date.now()): ResearchAnswer | null {
  const usable = input.evidence
    .filter(item => fresh(item, now) && citable(item) && judgmentStrength(item) > 0)
    .sort((a, b) => judgmentStrength(b) - judgmentStrength(a)
      || (Date.parse(b.observed_at) || 0) - (Date.parse(a.observed_at) || 0));
  const lead = usable[0];
  if (!lead) return null;

  const label = assetLabel(lead, input.assets);
  const judgments = lead.judgments!;
  const related = usable.slice(1, 3).filter(item => item.beat_id === lead.beat_id);

  const opening = lead.kind === "measurement"
    ? `The latest measured figure for ${label} is “${lead.text}”.`
    : `“${lead.text}” is the freshest matched report on ${label}.`;
  const match = read(Math.min(judgments.identity ?? 0, judgments.relevance ?? 0),
    "a strong match", "a reasonable match", "a weak match");
  const recency = read(judgments.novelty, "described as new information rather than a restatement of earlier coverage",
    "adding some detail to coverage already out", "largely restating coverage already out");
  const weight = read(judgments.materiality, "It is the kind of development that could matter near term.",
    "It may matter near term depending on what follows.", "On its own it is unlikely to change a near-term view.");
  const quality = `TypeSafe reads it as ${match} for ${label}, ${recency}. ${weight}`;
  const breadth = related.length
    ? related.length === 1 ? "One other report carries the same theme." : "Other reports carry the same theme."
    : "";
  const caveat = `Treat this as attributed reporting, not a settled fact, and not a prediction of how ${label} will trade.`;

  const reasoning: ResearchAnswer["reasoning"] = [{ kind: "observation", claim: lead.text, evidence_ids: [lead.id] }];
  reasoning.push({
    kind: "interpretation",
    claim: `If this reporting holds, it is the kind of development that could shift near-term expectations for ${label}; the supplied evidence does not measure the market reaction.`,
    evidence_ids: usable.slice(0, 3).map(item => item.id),
  });

  const candidate: ResearchAnswer = {
    answer: [opening, quality, breadth, caveat].filter(Boolean).join(" ").slice(0, 900),
    reasoning,
    unknowns: input.intent === "risk"
      ? ["How much of this is already reflected in expectations.", "Whether a later report contradicts it."]
      : ["Whether this is genuinely new information rather than a restatement."],
    next_checks: ["Read the original report.", "Check the next issuer or network update for confirmation."],
  };

  // Same grounding gate a generated answer had to pass, including the numeric check.
  return validateResearchAnswer(candidate, usable.slice(0, 3));
}

/**
 * One bounded, on-demand call. The signature is kept for the research and agent
 * routes; no network request is made and no token is required.
 */
export async function reasonAboutQuestion(input: ResearchModelInput, _token?: string | null,
  _request: typeof fetch = fetch, onFailure?: (reason: string) => void): Promise<ResearchAnswer | null> {
  const answer = composeResearchAnswer(input);
  if (!answer) { onFailure?.("insufficient_evidence"); return null; }
  return answer;
}
