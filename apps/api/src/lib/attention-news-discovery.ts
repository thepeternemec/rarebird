import { AttentionNewsDiscoverySchema, discoveryHeadline, usefulAttentionEvidence, type AttentionCandidate, type AttentionNewsDiscovery, type Development } from "@rarebird/contracts";
import type { Memory } from "./memory.js";

const HOUR = 3600_000;
type Story = AttentionCandidate["news"][number];
const recap = /\b(?:recap|round[- ]?up|technical analysis|price (?:analysis|update|action)|market wrap|what happened|why .{0,55}(?:up|down|rallied|fell|rose)|(?:surges?|jumps?|rallies|rallied|soars?|plunges?|drops?|tumbles?|slides?|gains?|falls?|rises?|rose|fell|climbs?|dips?|down|up)\s+(?:over |nearly |more than )?\d+(?:\.\d+)?\s*(?:%|percent)|hits? (?:a )?(?:new |record |all[- ]time )?(?:high|low))(?=\W|$)/i;

function nextCheck(title: string): string {
  if (/\b(SEC|CFTC|regulator|regulatory|filing|files|approval|court|lawsuit|ruling|ETF)\b/i.test(title))
    return "Check the official filing for a decision, conditions and effective date.";
  if (/\b(hack|exploit|breach|drain|outage|halts?|suspends?)\b/i.test(title))
    return "Check the incident update for confirmed impact and restored access.";
  if (/\b(upgrade|mainnet|launch|rollout|governance|proposal|vote)\b/i.test(title))
    return "Check the project’s release or vote record for confirmation and timing.";
  if (/\b(earnings|guidance|sales|revenue|profit|forecast)\b/i.test(title))
    return "Compare the company’s guidance with its previous outlook.";
  if (/\b(buyback|treasury|purchase|sale|unlocks?|issuance|supply|burns?)\b/i.test(title))
    return "Check the amount and timing, and whether the transaction has settled.";
  return "Look for a primary source confirming the terms and timing.";
}

/** No price coverage is a reason to leave the reaction unknown. Never infer that a story is unpriced. */
export function developmentFor(candidate: Pick<AttentionCandidate, "beat_id" | "news" | "market">, report: Story, now: number, memory?: Memory): Development | undefined {
  const published = Date.parse(report.published_at), age = now - published;
  if (!(age >= 0 && age < HOUR) || !report.known_at || !report.scored_at || !report.model || !report.request_hash
    || !(Date.parse(report.known_at) >= published && Date.parse(report.known_at) <= now)
    || !(Date.parse(report.scored_at) >= published && Date.parse(report.scored_at) <= now)
    || !usefulAttentionEvidence(candidate.beat_id, report) || report.novelty < .70 || report.materiality < .55
    || !discoveryHeadline(report.title) || recap.test(report.title)) return undefined;

  let prior: string | null = null;
  for (const pair of memory?.comparisons ?? []) {
    if (!(Date.parse(pair.scored_at) <= now)) continue;
    const other = pair.right === report.report_id ? pair.left : pair.left === report.report_id ? pair.right : null;
    if (!other || !candidate.news.some(n => n.report_id === other && Date.parse(n.published_at) < published
      && usefulAttentionEvidence(candidate.beat_id, n))) continue;
    if (pair.duplicate >= .90) return undefined;
    if (pair.same_event >= .80 && pair.duplicate < .50) prior = other;
  }

  // Check every saved price near publication. A rally followed by a reversal is still a move.
  const samples = (memory?.samples[candidate.beat_id] ?? []).filter(([at]) => at >= published - 20 * 60_000 && at <= now);
  const anchor = samples.filter(([at]) => at <= published).at(-1) ?? samples[0];
  const moved = candidate.market?.unusual === true || !!anchor && samples.some(([at, price]) =>
    at >= published && Math.abs(price / anchor[1] - 1) >= .01);
  const phase = moved ? "moving" : prior ? "follow_up" : "developing";
  const quality = report.identity * report.relevance * report.novelty * report.materiality;
  return { phase, report_id: report.report_id, published_at: report.published_at,
    valid_until: new Date(published + HOUR).toISOString(), prior_report_id: prior,
    priority: (90 * quality + (prior ? 10 : 0)) * 2 ** (-age / (HOUR / 2)), next_check: nextCheck(report.title) };
}

/** Keep routine news in the feed, behind recent developments. Never mix the heuristic with outcome odds. */
export function developmentRank(row: { development?: Development }) {
  const d = row.development;
  return !d || d.phase === "moving" ? 0 : 100 + d.priority;
}

function order(a: AttentionNewsDiscovery, b: AttentionNewsDiscovery) {
  return developmentRank(b) - developmentRank(a) || b.priority - a.priority
    || a.beat_id.localeCompare(b.beat_id) || a.report.report_id.localeCompare(b.report.report_id);
}

/** Built once from the worker's existing bounded read. No queries or model calls. */
export function newsDiscoveries(candidates: AttentionCandidate[], now: number, memory?: Memory): AttentionNewsDiscovery[] {
  return ["equity", "crypto"].flatMap(asset => candidates.filter(c => c.asset === asset).flatMap(candidate => {
    const reports = candidate.news.flatMap(n => {
      const age = now - Date.parse(n.published_at), scored = Date.parse(n.scored_at ?? "");
      if (n.title.length > 500 || n.source.length > 120 || n.url.length > 1000 || !/^https?:\/\//i.test(n.url) || !usefulAttentionEvidence(candidate.beat_id, n) || !discoveryHeadline(n.title) || n.novelty < .5 || age < 0 || age >= 12 * 3600_000
        || !n.model || !n.request_hash || !Number.isFinite(scored) || scored > now || scored < Date.parse(n.published_at)
        || n.known_at !== null && (Date.parse(n.known_at) > now || Date.parse(n.known_at) < Date.parse(n.published_at))) return [];
      const product = n.identity * n.relevance * n.novelty * n.materiality;
      const recency_weight = 2 ** (-age / ((2 + 10 * n.novelty * n.materiality) * 3600_000));
      const parsed = AttentionNewsDiscoverySchema.safeParse({
        development: developmentFor(candidate, n, now, memory),
        beat_id: candidate.beat_id, ticker: candidate.ticker, label: candidate.label, asset,
        known_at: n.known_at, expires_at: new Date(Date.parse(n.published_at) + 12 * 3600_000).toISOString(),
        priority: product * recency_weight * 100, score_kind: "heuristic_evidence_priority_not_probability",
        report: { ...n, product, recency_weight, contribution: product * recency_weight },
      });
      return parsed.success ? [parsed.data] : [];
    }).sort(order);
    return reports.slice(0, 1); // Diverse exact assets, not ten versions of Bitcoin reporting.
  }).sort(order).slice(0, 10));
}

export function currentNewsDiscoveries(value: unknown, now: number, asset?: string, beatId?: string, limit = 20): AttentionNewsDiscovery[] {
  if (!Array.isArray(value)) return [];
  return value.slice(0, 20).flatMap(item => {
    const parsed = AttentionNewsDiscoverySchema.safeParse(item);
    if (!parsed.success) return [];
    const n = parsed.data;
    if (asset && n.asset !== asset || beatId && n.beat_id !== beatId || !usefulAttentionEvidence(n.beat_id, n.report)
      || !/^https?:\/\//i.test(n.report.url) || !discoveryHeadline(n.report.title) || n.report.novelty < .5 || Date.parse(n.expires_at) <= now
      || Date.parse(n.expires_at) !== Date.parse(n.report.published_at) + 12 * 3600_000
      || Date.parse(n.report.published_at) > now || Date.parse(n.report.scored_at) > now || Date.parse(n.report.scored_at) < Date.parse(n.report.published_at)
      || n.known_at !== null && (Date.parse(n.known_at) > now || Date.parse(n.known_at) < Date.parse(n.report.published_at))) return [];
    if (n.development && Date.parse(n.development.valid_until) <= now) delete n.development;
    return [n];
  }).slice(0, limit);
}
