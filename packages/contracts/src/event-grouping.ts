import type { EventFlowResponse, EventReport, EventRelationship } from "./event-flow.js";

type Original = Pick<EventReport, "title" | "url" | "source" | "published_at">;
const text = (value: string) => value.normalize("NFKC").toLowerCase().replace(/\s+/gu, " ").trim();
const urlKey = (value: string) => {
  try {
    const url = new URL(value); url.hash = "";
    for (const key of [...url.searchParams.keys()]) if (/^utm_/i.test(key) || ["gclid", "fbclid"].includes(key)) url.searchParams.delete(key);
    url.searchParams.sort(); return url.toString();
  } catch { return value; }
};

/** An exact repeated source record is not a new development. A changed title or
 * a later recurring headline remains separate; lexical overlap alone never merges. */
export function sameOriginalReport(a: Original, b: Original): boolean {
  if (text(a.title) !== text(b.title) || text(a.source) !== text(b.source)) return false;
  const gap = Math.abs(Date.parse(a.published_at ?? "") - Date.parse(b.published_at ?? ""));
  return Number.isFinite(gap) && (gap <= 300_000 || (gap <= 86400_000 && urlKey(a.url) === urlKey(b.url)));
}
const pairKey = (a: string, b: string) => JSON.stringify([a, b].sort());
const scored = (value: number | null) => value !== null && Number.isFinite(value) && value >= .9 && value <= 1;

/** Reconcile already-created groups using stored judgments, including late pair
 * results and exact repeats across feeds. Complete-link prevents a transitive
 * bridge from merging distinct developments. Originals and judgments stay intact. */
export function coalesceEventGroups(events: EventFlowResponse["events"]): EventFlowResponse["events"] {
  const aliases = new Map<string, string>();
  const originals: EventReport[][] = [];
  for (const report of new Map(events.flatMap(event => event.reports).map(report => [report.report_id, report])).values()) {
    const group = originals.find(group => group.every(other => sameOriginalReport(other, report)));
    if (group) { aliases.set(report.report_id, group[0]!.report_id); group.push(report); }
    else { aliases.set(report.report_id, report.report_id); originals.push([report]); }
  }
  const canonicalPair = (a: string, b: string) => pairKey(aliases.get(a) ?? a, aliases.get(b) ?? b);
  const pairs = new Map<string, EventRelationship>();
  for (const event of events) for (const pair of event.relationships) {
    const key = canonicalPair(pair.left_report_id, pair.right_report_id), old = pairs.get(key);
    if (!old || Date.parse(pair.scored_at ?? "") > Date.parse(old.scored_at ?? "") || (old.status !== "scored" && pair.status === "scored")) pairs.set(key, pair);
  }
  const compatible = (a: EventReport, b: EventReport) => {
    if (aliases.get(a.report_id) === aliases.get(b.report_id)) return true;
    const pair = pairs.get(canonicalPair(a.report_id, b.report_id));
    return pair?.status === "scored" && scored(pair.same_event_probability);
  };
  const groups: EventFlowResponse["events"] = [];
  for (const event of [...events].sort((a, b) => a.first_recorded_at.localeCompare(b.first_recorded_at) || a.event_id.localeCompare(b.event_id))) {
    const target = groups.find(group => group.reports.length > 0 && event.reports.length > 0 && group.reports.every(a => event.reports.every(b => compatible(a, b))));
    if (!target) { groups.push({ ...event, reports: [...event.reports], relationships: [...event.relationships] }); continue; }
    target.reports = [...new Map([...target.reports, ...event.reports].map(report => [report.report_id, report])).values()];
    target.relationships = [...new Map([...target.relationships, ...event.relationships].map(pair => [pairKey(pair.left_report_id, pair.right_report_id), pair])).values()];
    target.version = Math.max(target.version, event.version);
    target.updated_at = target.updated_at > event.updated_at ? target.updated_at : event.updated_at;
    target.status = target.status === "failed" || event.status === "failed" ? "failed" : target.status === "pending" || event.status === "pending" ? "pending" : target.status === "stale" && event.status === "stale" ? "stale" : "scored";
  }
  return groups.sort((a, b) => b.updated_at.localeCompare(a.updated_at));
}
