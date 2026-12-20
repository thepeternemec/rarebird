import type { AttentionAssessmentFeedResponse } from "@rarebird/contracts/attention-assessment";

// A successful request can return no articles. The scoring queue and the cap
// on published results are separate from the health of those requests.
export function newsCoverage(feed: AttentionAssessmentFeedResponse | null | undefined, now: number) {
  if (!feed || feed.status === "unavailable" || !(Date.parse(feed.generated_at) <= now)) {
    return { label: "News unavailable", summary: "News unavailable", counts: null, current: false };
  }
  const health = feed.coverage;
  if (health.worker_status === "stale" || !(Date.parse(feed.valid_until) > now)) {
    return { label: "Refresh news", summary: "Refresh news", counts: null, current: false };
  }
  const { news_requests: total, news_succeeded: passed } = health;
  const counts = total != null && total > 0 && passed != null && passed <= total ? { passed, total } : null;
  const checks = counts ? `${counts.passed}/${counts.total} news checks` : "Checks unknown";
  const scoring = health.worker_status === "disabled" ? "Scoring paused"
    : health.worker_status === "unavailable" ? "Scoring unavailable" : null;
  const limits: string[] = [];
  if (scoring) limits.push(scoring);
  if (health.pending_mappings) limits.push(`${health.pending_mappings} awaiting scoring`);
  else if (health.worker_status === "partial") limits.push("Scoring incomplete");
  if (health.truncated) limits.push("Result limit reached");
  if (!limits.length && feed.status === "partial" && (!counts || counts.passed === counts.total)) limits.push("Limited results");
  return { label: scoring ?? checks, summary: [checks, ...limits].join(" · "), counts, current: true };
}
