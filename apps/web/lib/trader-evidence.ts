import { coalesceEventGroups, sameOriginalReport, DEFAULT_ASSET_THRESHOLDS, routeAssetHeadline,
  type AssetHeadline, type EventFlowResponse, type EventReport } from "@rarebird/contracts";

export type TraderTopic = EventReport["topics"][number];
export type TraderReport = { id: string; title: string; source: string; url: string; published_at: string | null; first_seen_at: string; topic: TraderTopic | null };
export type TraderStory = { id: string; lead: TraderReport; reports: TraderReport[]; relationships: EventFlowResponse["events"][number]["relationships"] };
export function traderRoute(topic: TraderTopic | null): "accepted" | "review" | "excluded" | "unscored" {
  if (!topic || topic.status !== "scored" || ![topic.identity_probability, topic.relevance_probability].every(value => typeof value === "number" && Number.isFinite(value) && value >= 0 && value <= 1)) return "unscored";
  return routeAssetHeadline(topic.identity_probability!, topic.relevance_probability!, DEFAULT_ASSET_THRESHOLDS);
}
const report = (row: EventReport, beatId: string): TraderReport => ({ id: row.report_id, title: row.title, source: row.source, url: row.url,
  published_at: row.published_at, first_seen_at: row.first_seen_at, topic: row.topics.find(topic => topic.beat_id === beatId) ?? null });
const byDate = (a: TraderReport, b: TraderReport) => (Date.parse(b.published_at ?? "") || 0) - (Date.parse(a.published_at ?? "") || 0);

/** Join by exact source identity, never ticker text or event-level maxima. Every
 * displayed probability belongs to the displayed report and selected beat. */
export function traderEvidence(beatId: string, headlines: AssetHeadline[], flow: EventFlowResponse | null, now: number) {
  const scoredReports = (flow?.events ?? []).flatMap(event => event.reports).filter(row => row.topics.some(topic => topic.beat_id === beatId));
  const resolved = (original: Pick<EventReport, "title" | "url" | "source" | "published_at">, id: string) => scoredReports
    .filter(row => row.report_id === id || sameOriginalReport(row, original))
    .sort((a, b) => (Date.parse(b.topics.find(t => t.beat_id === beatId)?.scored_at ?? "") || 0) - (Date.parse(a.topics.find(t => t.beat_id === beatId)?.scored_at ?? "") || 0)
      || Number(b.report_id === id) - Number(a.report_id === id))[0];
  const mapHeadline = (headline: AssetHeadline): TraderReport => {
    const match = resolved(headline, `r_${headline.id}`);
    return match ? report(match, beatId) : { ...headline, id: `r_${headline.id}`, first_seen_at: headline.first_indexed_at, topic: null };
  };
  const inWindow = (row: TraderReport) => {
    const at = Date.parse(row.published_at ?? "");
    return Number.isFinite(at) && at <= now + 300_000 && at >= now - 86400_000;
  };
  const eligible = (row: TraderReport) => inWindow(row) && traderRoute(row.topic) !== "excluded";
  const stories: TraderStory[] = [];
  for (const event of coalesceEventGroups(flow?.events ?? [])) {
    const members = event.reports.filter(row => row.topics.some(t => t.beat_id === beatId)).map(row => report(resolved(row, row.report_id) ?? row, beatId)).filter(eligible).sort(byDate);
    if (!members.length) continue;
    const unique = members.filter((row, index) => !members.slice(0, index).some(previous => sameOriginalReport(row, previous)));
    const lead = unique.find(row => traderRoute(row.topic) === "accepted") ?? unique[0]!;
    stories.push({ id: event.event_id, lead, reports: unique, relationships: event.relationships });
  }
  for (const headline of headlines) {
    const row = mapHeadline(headline);
    if (!eligible(row) || stories.some(story => story.reports.some(member => member.id === row.id || sameOriginalReport(member, row)))) continue;
    stories.push({ id: row.id, lead: row, reports: [row], relationships: [] });
  }
  // Scored evidence first: a reader should see what TypeSafe judged before the
  // still-unscored arrivals, which would otherwise fill the first page with dashes.
  const hasScores = (story: TraderStory) => traderRoute(story.lead.topic) === "unscored" ? 1 : 0;
  stories.sort((a, b) => hasScores(a) - hasScores(b) || byDate(a.lead, b.lead));
  const originals = [...new Map([...headlines.map(headline => ({ ...mapHeadline(headline), id: `r_${headline.id}` })),
    ...scoredReports.map(row => report(row, beatId))].map(row => [row.id, row])).values()];
  return { stories, excluded: scoredReports.filter(row => inWindow(report(row, beatId)) && traderRoute(report(row, beatId).topic) === "excluded").length,
    scored: stories.filter(story => traderRoute(story.lead.topic) !== "unscored").length,
    duplicates: Math.max(0, originals.filter(eligible).length - stories.reduce((n, story) => n + story.reports.length, 0)) };
}
