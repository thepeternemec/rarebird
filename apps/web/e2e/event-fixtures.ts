import type { EventFlowResponse } from "@rarebird/contracts";

/** Deterministic TEST-ONLY semantic judgments. Never shipped as application data. */
export const EVENT_AT = "2026-11-30T15:00:00.000Z";
export const EVENT_APPLE = "b_7d5acdda6186";
export const EVENT_BITCOIN = "b_06c91290de1c";
export type EventScenario = "ready" | "pending" | "not_configured" | "empty" | "unavailable" | "stale" | "budget_exhausted" | "failed";
export function eventFixture(mode: EventScenario = "ready", beat = "", before = ""): EventFlowResponse {
  const topic = { beat_id: EVENT_APPLE, label: "Apple", ticker: "AAPL", asset: "equity", identity_probability: .973, relevance_probability: .812, novelty_probability: .88, materiality_probability: .76, status: "scored" as const, scored_at: EVENT_AT, model: "TEST-ONLY-model", request_hash: "TEST-ONLY-mapping-request", market: { provider: "TEST-ONLY-market", instrument: "AAPL", status: "stale" as const, price_usd: 123.45, observed_at: EVENT_AT, source_url: "https://example.com/test-only-market" } };
  const report = { report_id: "fixture-report-1", title: "TEST ONLY: Apple and Bitcoin payment service announcement", url: "https://example.com/test-only-original", source: "TEST ONLY Original Wire", published_at: EVENT_AT, first_seen_at: EVENT_AT, topics: [topic, { ...topic, beat_id: EVENT_BITCOIN, label: "Bitcoin", ticker: "BTC", asset: "crypto", identity_probability: .841, relevance_probability: .732, market: null }] };
  const event: EventFlowResponse["events"][number] = { event_id: "fixture-event-1", version: 2, title: report.title, first_recorded_at: EVENT_AT, updated_at: EVENT_AT, status: mode === "stale" ? "stale" : mode === "pending" ? "pending" : "scored", reports: [report, { ...report, report_id: "fixture-report-2", title: "TEST ONLY: Separate report of payment announcement", url: "https://example.com/test-only-second", source: "TEST ONLY Journal", topics: [topic] }], relationships: [{ left_report_id: "fixture-report-1", right_report_id: "fixture-report-2", same_event_probability: .946, duplicate_probability: .123, status: "scored", scored_at: EVENT_AT, model: "TEST-ONLY-pair-model", request_hash: "TEST-ONLY-pair-request" }] };
  if (mode === "pending" || mode === "failed") {
    const status = mode === "failed" ? "failed" : "pending";
    event.status = status;
    event.reports = event.reports.map(row => ({ ...row, topics: row.topics.map(mapping => ({ ...mapping, identity_probability: null, relevance_probability: null, novelty_probability: null, materiality_probability: null, status, model: null, request_hash: null, scored_at: null })) }));
    event.relationships = event.relationships.map(pair => ({ ...pair, same_event_probability: null, duplicate_probability: null, status, model: null, request_hash: null, scored_at: null }));
  }
  const earlier = { ...event, event_id: "fixture-event-older", version: 1, title: "TEST ONLY: Earlier retained event", relationships: [], reports: [{ ...report, report_id: "fixture-older-report" }] };
  const events = ["empty", "not_configured", "unavailable"].includes(mode) || (beat && ![EVENT_APPLE, EVENT_BITCOIN].includes(beat)) ? [] : before ? [event, earlier] : [event];
  return { status: mode === "not_configured" ? "not_configured" : mode === "unavailable" ? "unavailable" : mode === "pending" ? "pending" : ["failed", "stale"].includes(mode) ? "partial" : "ready", generated_at: EVENT_AT, events,
    coverage: { events_returned: events.length, reports_returned: events.reduce((count, item) => count + item.reports.length, 0), scored_mappings: ["pending", "failed"].includes(mode) ? 0 : events.length ? 3 : 0, pending_mappings: mode === "pending" ? 3 : 0, failed_mappings: mode === "failed" ? 3 : 0, scope: "persisted_bounded_candidates", latest_source_at: events.length ? EVENT_AT : null },
    processing: { enabled: mode !== "not_configured", status: mode === "not_configured" ? "disabled" : mode === "budget_exhausted" ? "budget_exhausted" : mode === "failed" ? "failed" : "idle", last_run_at: mode === "not_configured" ? null : EVENT_AT, last_success_at: mode === "not_configured" ? null : EVENT_AT, model: mode === "not_configured" ? null : "TEST-ONLY-processor", method: "typesafe_semantic_probabilities", daily_question_cap: 50, daily_usd_cap: null, questions_reserved_today: mode === "budget_exhausted" ? 50 : 8, reason: "TEST ONLY: deterministic fixture; no paid calls or background processing." },
    usage: { scope: "rarebird_typesafe_calls", timezone: "UTC", tracking_started_at: EVENT_AT, pricing_source: "https://docs.typesafe.ai/models", pricing_checked_at: "2026-12-02", status: "available", days: [
      { day: "2026-12-02", requests: 3, succeeded: 2, failed: 1, pending: 0, manual_requests: 1, event_requests: 2, input_tokens: 12345, output_tokens: 678, estimated_cost_usd: 0.00051849, unknown_cost_requests: 1 },
      { day: "2026-12-01", requests: 0, succeeded: 0, failed: 0, pending: 0, manual_requests: 0, event_requests: 0, input_tokens: 0, output_tokens: 0, estimated_cost_usd: 0, unknown_cost_requests: 0 },
    ] },
    pagination: { limit: 20, has_more: !before && events.length > 0, next_before: !before && events.length ? "42" : null }, limitations: ["TEST ONLY: synthetic judgments, not real market reporting."] };
}
