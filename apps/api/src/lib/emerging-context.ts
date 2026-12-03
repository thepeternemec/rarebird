import { EmergingContextSchema, EmergingEvidenceSchema, type AttentionCandidate, type EmergingContext, type EmergingEvidence } from "@rarebird/contracts";

export type EmergingSourceRow = { beat_id: string; report_id: string; event_id: string | null; title: string; url: string; source: string;
  published_at: string | null; known_at: string | null; excerpt?: string | null; provider_uri?: string | null };
// Owner-controlled feed namespace AND exact asset/host are required. A familiar publisher name is never proof.
const PRIMARY_FEEDS = [
  ["b_06c91290de1c", "bitcoin-core", "bitcoincore.org"],
  ["b_edbc5b5af755", "ethereum-foundation", "blog.ethereum.org"],
  ["b_7d5acdda6186", "apple-newsroom", "www.apple.com"],
  ["b_bb964843350e", "nvidia-ir", "investor.nvidia.com"],
] as const;
export function primarySource(row: EmergingSourceRow): boolean {
  try { const url = new URL(row.url); return url.protocol === "https:" && !url.username && !url.password && !url.port && PRIMARY_FEEDS.some(([beat, id, host]) => {
    const prefix = `primary-feed:v1:${id}:`;
    return row.beat_id === beat && row.provider_uri?.startsWith(prefix) && row.provider_uri.length > prefix.length && url.hostname === host;
  }); } catch { return false; }
}
const folded = (s: string) => s.normalize("NFKC").toLowerCase().replace(/[^\p{L}\p{N}]+/gu, " ").trim();
/** A stored provider excerpt is attributed secondary evidence, never proof of a primary disclosure.
 * RSS link descriptions and a headline copied into an excerpt are not source prose. */
export function sourceExcerpt(row: EmergingSourceRow): string | null {
  const text = row.excerpt?.replace(/<[^>]*>/g, " ").replace(/\s+/g, " ").trim();
  if (!text || text.length < 24 || folded(text) === folded(row.title) || /^https?:\/\/\S+$/i.test(text)) return null;
  try {
    const url = new URL(row.url);
    if (!row.source.trim() || !["http:", "https:"].includes(url.protocol) || url.username || url.password || /(^|\.)google\.[a-z.]+$/i.test(url.hostname)) return null;
  } catch { return null; }
  return text.slice(0, 320);
}
export function emergingEvidence(row: EmergingSourceRow): EmergingEvidence | null {
  const excerpt = sourceExcerpt(row);
  const parsed = EmergingEvidenceSchema.safeParse({ report_id: row.report_id, event_id: row.event_id, title: row.title,
    url: row.url, source: row.source, published_at: row.published_at, known_at: row.known_at, excerpt,
    source_kind: primarySource(row) ? "primary" : excerpt ? "secondary" : "unknown" });
  return parsed.success ? parsed.data : null;
}
/** Earlier knowledge is intentionally stricter than assessment-time availability. No later
 * publication or later-collected reporting may fill an earlier report's baseline. */
export function buildEmergingContext(candidate: AttentionCandidate, rows: EmergingSourceRow[], retained: EmergingEvidence[] = [], truncated = false): EmergingContext | undefined {
  const lead = [...candidate.news].sort((a, b) => Date.parse(b.published_at) - Date.parse(a.published_at) || a.report_id.localeCompare(b.report_id))[0];
  if (!lead) return undefined;
  const supplied = rows.find(r => r.beat_id === candidate.beat_id && r.report_id === lead.report_id);
  const report = supplied ? emergingEvidence(supplied) : emergingEvidence({ ...lead, beat_id: candidate.beat_id, event_id: lead.event_id ?? null });
  if (!report) return undefined;
  const cutoff = Date.parse(report.published_at);
  const pool = [...rows.filter(r => r.beat_id === candidate.beat_id).map(emergingEvidence).filter((r): r is EmergingEvidence => r !== null), ...retained];
  const seen = new Set<string>();
  const prior = pool.filter(r => {
    if (r.report_id === report.report_id || r.known_at === null ||
      Date.parse(r.published_at) >= cutoff || Date.parse(r.known_at) >= cutoff ||
      (report.known_at !== null && Date.parse(r.known_at) > Date.parse(report.known_at))) return false;
    const key = `${r.source}:${folded(r.title)}`;
    if (seen.has(key)) return false;
    seen.add(key); return true;
  }).sort((a, b) => Date.parse(b.published_at) - Date.parse(a.published_at) || a.report_id.localeCompare(b.report_id));
  // Supplied history is a bounded exact-asset comparison, never an exhaustive event archive.
  // A genuinely first event (or fragmented/unmaterialized group) still needs an asset baseline.
  const sameEvent = report.event_id ? prior.filter(r => r.event_id === report.event_id).slice(0, 4) : [];
  const prioritized = new Set(sameEvent.map(r => r.report_id));
  const earlier = [...sameEvent, ...prior.filter(r => !prioritized.has(r.report_id)).slice(0, 6 - sameEvent.length)];
  return EmergingContextSchema.parse({ report, earlier_reports: earlier,
    prior_coverage: truncated ? "truncated" : earlier.length ? "supplied" : "missing",
    // Neither consensus vintages, extracted guidance nor a milestone registry is collected today.
    expectations: [], milestones: [] });
}
export function retainedEmergingEvidence(records: unknown[]): EmergingEvidence[] {
  return records.flatMap(value => {
    const parsed = EmergingContextSchema.safeParse(value);
    return parsed.success ? [parsed.data.report, ...parsed.data.earlier_reports] : [];
  });
}
