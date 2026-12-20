import type { AttentionAssessmentFeedResponse } from "@rarebird/contracts/attention-assessment";

// A successful request can return no articles. The scoring queue and the cap
// on published results are separate from the health of those requests.
export function newsCoverage(feed: AttentionAssessmentFeedResponse | null | undefined, now: number) {
  if (!feed || feed.status === "unavailable" || !(Date.parse(feed.generated_at) <= now)) {
    return { label: "News unavailable", summary: "News unavailable", counts: null, current: false };
  }
  const health = feed.coverage;
  const matching = health.matching_status ?? health.worker_status;
  if (health.worker_status === "stale" || matching === "stale" || !(Date.parse(feed.valid_until) > now)) {
    return { label: "Refresh news", summary: "Refresh news", counts: null, current: false };
  }
  const { news_requests: total, news_succeeded: passed } = health;
  const counts = total != null && total > 0 && passed != null && passed <= total ? { passed, total } : null;
  const checks = counts ? `${counts.passed}/${counts.total} news checks` : "Checks unknown";
  const scoring = matching === "disabled" ? "Scoring paused"
    : matching === "unavailable" ? "Scoring unavailable" : null;
  const pending = health.pending_mappings ?? 0;
  const reserved = Math.min(pending, health.reserved_unscored ?? 0);
  const shown = feed.news_discoveries?.length ?? 0;
  const limits: string[] = [];
  if (scoring) limits.push(scoring);
  if (pending > reserved) limits.push(`${pending - reserved} awaiting scoring`);
  if (reserved) limits.push(`${reserved} unscored (no automatic retry)`);
  if (!pending && matching === "partial") limits.push("Scoring incomplete");
  if (health.eligible_discoveries != null && health.eligible_discoveries > shown) {
    limits.push(`${shown} of ${health.eligible_discoveries} discoveries shown`);
  } else if (health.truncated) limits.push("Result limit reached");
  if (!limits.length && feed.status === "partial" && (!counts || counts.passed === counts.total)) limits.push("Limited results");
  return { label: scoring ?? checks, summary: [checks, ...limits].join(" · "), counts, current: true };
}
