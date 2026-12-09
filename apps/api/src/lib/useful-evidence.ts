import { evidenceIdentitySupported } from "@rarebird/contracts";
import type { EventFlowResponse, EventTopicSchema } from "@rarebird/contracts";
import type { z } from "zod";

// Useful ticker evidence requires identity, relevance and materiality. Original semantic judgments are never rewritten.
export const USEFUL_IDENTITY = .9;
export const USEFUL_RELEVANCE = .65;
export const USEFUL_MATERIALITY = .4;
export const USEFUL_WINDOW_HOURS = 24;
export function usefulMapping(topic: z.infer<typeof EventTopicSchema>, beatId?: string) {
  return (!beatId || topic.beat_id === beatId) && topic.status === "scored"
    && topic.identity_probability !== null && topic.identity_probability >= USEFUL_IDENTITY
    && topic.relevance_probability !== null && topic.relevance_probability >= USEFUL_RELEVANCE
    && topic.materiality_probability !== null && topic.materiality_probability >= USEFUL_MATERIALITY;
}
export function usefulEventFlow(flow: EventFlowResponse, beatId?: string, now = Date.now()): EventFlowResponse {
  const seen = new Set<string>(), kept = new Set<string>();
  const pairs = flow.events.flatMap(e => e.relationships);
  const events = flow.events.flatMap(event => {
    const reports = event.reports.flatMap(report => {
      const topics = report.topics.filter(t => usefulMapping(t, beatId) && evidenceIdentitySupported(t.beat_id, report.title));
      const at = Date.parse(report.published_at ?? "");
      const title = report.title.trim().toLowerCase().replace(/\s+/g, " ");
      if (!topics.length || !Number.isFinite(at) || at > now || now - at > USEFUL_WINDOW_HOURS * 3600000 || seen.has(title)) return [];
      if (pairs.some(p => p.status === "scored" && (p.duplicate_probability ?? 0) >= .9 &&
        ((p.left_report_id === report.report_id && kept.has(p.right_report_id)) || (p.right_report_id === report.report_id && kept.has(p.left_report_id))))) return [];
      seen.add(title); kept.add(report.report_id);
      return [{ ...report, topics }];
    });
    if (!reports.length) return [];
    return [{ ...event, title: reports[0]!.title, reports }];
  });
  for (const event of events) event.relationships = event.relationships.filter(p => kept.has(p.left_report_id) && kept.has(p.right_report_id));
  const mappings = events.flatMap(e => e.reports.flatMap(r => r.topics));
  const times = events.flatMap(e => e.reports.map(r => r.published_at!)).sort();
  const { usage: _usage, ...rest } = flow;
  return { ...rest, events, coverage: { ...flow.coverage, events_returned: events.length,
    reports_returned: events.reduce((n,e) => n + e.reports.length, 0), scored_mappings: mappings.length,
    pending_mappings: 0, failed_mappings: 0, latest_source_at: times.at(-1) ?? null },
    limitations: ["Only latest-day saved mappings with identity >= 0.90, relevance >= 0.65 and materiality >= 0.40 are shown. Rejected, unscored and known duplicate reports are omitted; an empty page is not proof of no news. Raw candidates remain at /api/v2/events and /api/v2/typesafe-data.", ...flow.limitations] };
}
