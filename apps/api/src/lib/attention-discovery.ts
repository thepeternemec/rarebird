import { createHash } from "node:crypto";
import type { AttentionAssessment, AttentionMarketObservation } from "@rarebird/contracts";
import { emergingPriority } from "./emerging-events.js";

const MINUTE = 60_000;
const reportKeys = (row: AttentionAssessment) => row.news.filter(n => row.emerging ? row.emerging.qualifies && n.report_id === row.emerging.report_id : n.novelty >= .5 && n.materiality >= .5)
  .map(n => ({ eventKey: n.event_id ? `event:${n.event_id}` : null, key: createHash("sha256").update(n.title.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, " ").trim()).digest("hex"), at: Date.parse(n.published_at) }));
const identities = (news: ReturnType<typeof reportKeys>) => news.flatMap(n => n.eventKey ? [n.key, n.eventKey] : [n.key]);
/** Compare against the last material-change anchor, so small changes can accumulate.
 * These are disclosed discovery heuristics, never statistical significance or price predictions. */
export function materialMarketChange(a: AttentionMarketObservation | null, b: AttentionMarketObservation | null): boolean {
  if (!b) return false;
  if (!a) return b.unusual;
  if (a.unusual !== b.unusual || a.detector !== b.detector) return true;
  const changed = (key: "return_percent" | "relative_return_percent" | "residual_z" | "relative_volume" | "volatility_ratio" | "spread_bps" | "acceleration_percent", floor: number) => {
    const before = a[key], after = b[key];
    return typeof after === "number" && (typeof before !== "number" ? Math.abs(after) >= floor : Math.abs(after - before) >= Math.max(floor, Math.abs(before) * .25));
  };
  return changed("return_percent", .5) || changed("relative_return_percent", .3) || changed("residual_z", 1)
    || changed("relative_volume", 1) || changed("volatility_ratio", .5) || changed("spread_bps", 5) || changed("acceleration_percent", .2);
}

/** Assessment IDs/evaluation clocks remain exact. A routine reassessment cannot renew the discovery clock. */
export function trackAttentionDiscovery(row: AttentionAssessment, previous: AttentionAssessment | null): AttentionAssessment {
  const at = Date.parse(row.evaluated_at), prior = previous?.beat_id === row.beat_id ? previous : null;
  const old = prior?.discovery;
  const keys = reportKeys(row), seen = new Set(old?.report_keys ?? (prior ? identities(reportKeys(prior)) : []));
  const deltaReport = row.emerging?.qualifies && row.emerging.substantive_update ? row.news.find(n => n.report_id === row.emerging!.report_id) : undefined;
  const deltaKey = deltaReport ? createHash("sha256").update(deltaReport.title.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, " ").trim()).digest("hex") : null;
  const added = keys.filter(n => !seen.has(n.key) && (n.key === deltaKey || !n.eventKey || !seen.has(n.eventKey)));
  // Price changes update response state, not the prominence of unchanged news.
  const marketChanged = !row.emerging?.qualifies && materialMarketChange(old?.anchor ?? prior?.market ?? null, row.market);
  const sourceTime = (value: AttentionAssessment) => value.market?.unusual ? Date.parse(value.market.observed_at)
    : value.news.length ? Math.max(...value.news.map(n => Date.parse(n.published_at))) : value.market ? Date.parse(value.market.observed_at) : 0;
  const initialAt = sourceTime(row);
  const previousAt = old ? Date.parse(old.changed_at) : prior ? Math.min(Date.parse(prior.created_at), sourceTime(prior)) : initialAt;
  const changedAt = !prior ? initialAt : Math.max(previousAt,
    added.length ? Math.max(...added.map(n => n.at)) : previousAt,
    marketChanged && row.market ? Date.parse(row.market.observed_at) : previousAt);
  return { ...row, discovery: {
    tracked_since: old?.tracked_since ?? row.evaluated_at,
    changed_at: new Date(Math.min(at, changedAt)).toISOString(),
    reason: !prior ? "first_observed" : marketChanged ? "market_change" : added.length && changedAt > previousAt ? "new_reporting" : old?.reason ?? "first_observed",
    report_keys: [...new Set([...seen, ...identities(keys)])].slice(-64),
    anchor: !prior || marketChanged ? row.market : old?.anchor ?? prior.market,
  } };
}

/** Sources, not ingestion/scoring clocks, determine fallback age for legacy records.
 * Ongoing watches keep 35% weight; a 30-minute half-life opens space for new evidence. */
export function discoveryPriority(row: AttentionAssessment, now: number): number {
  const sourceAt = row.market?.unusual ? Date.parse(row.market.observed_at) : row.news.length ? Math.max(...row.news.map(n => Date.parse(n.published_at))) : row.market ? Date.parse(row.market.observed_at) : 0;
  const changedAt = Date.parse(row.discovery?.changed_at ?? "") || sourceAt;
  const age = Math.max(0, now - changedAt);
  const base = row.emerging ? row.emerging.qualifies ? emergingPriority(row.emerging) : row.attention_score * .6 : row.attention_score;
  return base * (.35 + .65 * 2 ** (-age / (30 * MINUTE)));
}
