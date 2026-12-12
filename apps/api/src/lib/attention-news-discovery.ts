import { AttentionNewsDiscoverySchema, discoveryHeadline, usefulAttentionEvidence, type AttentionCandidate, type AttentionNewsDiscovery } from "@rarebird/contracts";

/** Built once from the worker's existing bounded read. No queries or model calls. */
export function newsDiscoveries(candidates: AttentionCandidate[], now: number): AttentionNewsDiscovery[] {
  return ["equity", "crypto"].flatMap(asset => candidates.filter(c => c.asset === asset).flatMap(candidate => {
    const reports = candidate.news.flatMap(n => {
      const age = now - Date.parse(n.published_at), scored = Date.parse(n.scored_at ?? "");
      if (n.title.length > 500 || n.source.length > 120 || n.url.length > 1000 || !/^https?:\/\//i.test(n.url) || !usefulAttentionEvidence(candidate.beat_id, n) || !discoveryHeadline(n.title) || n.novelty < .5 || age < 0 || age >= 12 * 3600_000
        || !n.model || !n.request_hash || !Number.isFinite(scored) || scored > now || scored < Date.parse(n.published_at)
        || n.known_at !== null && (Date.parse(n.known_at) > now || Date.parse(n.known_at) < Date.parse(n.published_at))) return [];
      const product = n.identity * n.relevance * n.novelty * n.materiality;
      const recency_weight = 2 ** (-age / ((2 + 10 * n.novelty * n.materiality) * 3600_000));
      const parsed = AttentionNewsDiscoverySchema.safeParse({
        beat_id: candidate.beat_id, ticker: candidate.ticker, label: candidate.label, asset,
        known_at: n.known_at, expires_at: new Date(Date.parse(n.published_at) + 12 * 3600_000).toISOString(),
        priority: product * recency_weight * 100, score_kind: "heuristic_evidence_priority_not_probability",
        report: { ...n, product, recency_weight, contribution: product * recency_weight },
      });
      return parsed.success ? [parsed.data] : [];
    }).sort((a, b) => b.priority - a.priority || a.report.report_id.localeCompare(b.report.report_id));
    return reports.slice(0, 1); // Diverse exact assets, not ten versions of Bitcoin reporting.
  }).sort((a, b) => b.priority - a.priority || a.beat_id.localeCompare(b.beat_id)).slice(0, 10));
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
    return [n];
  }).slice(0, limit);
}
