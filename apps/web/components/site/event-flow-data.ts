// Presentation helpers for persisted reads; no inference is initiated here.
import { DEFAULT_ASSET_THRESHOLDS, routeAssetHeadline, type AssetRoute, type EventFlowResponse } from "@rarebird/contracts";
export { DEFAULT_ASSET_THRESHOLDS } from "@rarebird/contracts";
export type { EventFlowResponse } from "@rarebird/contracts";
export type FlowEvent = EventFlowResponse["events"][number];
export type EventTopic = FlowEvent["reports"][number]["topics"][number];
export type EventScore = Pick<EventTopic, "status" | "scored_at" | "model" | "request_hash">;

export function probability(value: number | null | undefined): string {
  return typeof value === "number" && Number.isFinite(value) && value >= 0 && value <= 1 ? `${(value * 100).toFixed(1)}%` : "Not scored";
}
export function mappingRoute(topic: EventTopic): AssetRoute | "unscored" {
  const identity = topic.identity_probability, relevance = topic.relevance_probability;
  if (topic.status !== "scored" || typeof identity !== "number" || typeof relevance !== "number"
    || !Number.isFinite(identity) || !Number.isFinite(relevance) || identity < 0 || identity > 1 || relevance < 0 || relevance > 1) return "unscored";
  return routeAssetHeadline(identity, relevance, DEFAULT_ASSET_THRESHOLDS);
}
export const mappingRouteLabels = { accepted: "Accepted by display policy", review: "Review mapping", excluded: "Excluded by display policy", unscored: "Unscored mapping" } as const;
export function eventTopics(event: FlowEvent): EventTopic[] {
  return [...new Map(event.reports.flatMap(report => report.topics).map(topic => [topic.beat_id, topic])).values()];
}
export function mergeEvents(previous: FlowEvent[], incoming: FlowEvent[]): FlowEvent[] {
  const events = new Map(previous.map(event => [event.event_id, event]));
  for (const event of incoming) {
    const old = events.get(event.event_id);
    if (!old || event.version >= old.version) events.set(event.event_id, event);
  }
  return [...events.values()];
}
export function relationshipLabel(pair: FlowEvent["relationships"][number]): string {
  if (pair.status !== "scored" || pair.same_event_probability === null || pair.duplicate_probability === null) return "Review relationship · unscored";
  if (pair.same_event_probability >= .9 && pair.duplicate_probability >= .9) return "Likely duplicate";
  if (pair.same_event_probability >= .9 && pair.duplicate_probability <= .1) return "Same-event candidate · low duplicate probability";
  if (pair.same_event_probability <= .1) return "Low same-event probability";
  return "Review relationship";
}
export function sourceHref(value: string): string | undefined {
  try { const url = new URL(value); return ["https:", "http:"].includes(url.protocol) ? value : undefined; } catch { return undefined; }
}
// A priced subtotal is not the invoice. Keep tiny nonzero costs visible.
export function estimatedUsd(value: number | null | undefined): string {
  if (typeof value !== "number" || !Number.isFinite(value) || value < 0) return "Unknown";
  return value > 0 && value < .000001 ? "<$0.000001" : `$${value.toFixed(6)}`;
}
export function dailyQuestionLimit(value: number | null | undefined): string {
  return value === null ? "No daily limit" : value === undefined ? "Not supplied" : `${value.toLocaleString("en-US")} questions`;
}
export const eventStatusText = {
  ready: "Stored event snapshot", partial: "Partial processing coverage", pending: "Reports awaiting scoring",
  not_configured: "Event processing is not configured", unavailable: "Stored events are unavailable",
} as const;
