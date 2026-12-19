import { developmentFor, developmentRank } from "./attention-news-discovery.js";
import { usefulAttentionEvidence } from "@rarebird/contracts";
import type { AttentionAssessment } from "@rarebird/contracts";

type Evidence = Pick<AttentionAssessment, "beat_id" | "label" | "finding" | "market" | "news" | "jev" | "emerging">;
const rounded = (n: number) => Number(n.toFixed(2));
const signed = (n: number) => `${n >= 0 ? "+" : ""}${rounded(n)}`;

/** Explain saved evidence only. No model call, new judgment, expiry or score change. */
export function explainAttentionEvidence(row: Evidence, now: number): Pick<AttentionAssessment, "what_changed" | "why_now" | "lead_report_id"> {
  const { market, news, label, finding, jev: { scores } } = row;
  const emergingReport = row.emerging?.qualifies ? news.find(n => n.report_id === row.emerging!.report_id) : undefined;
  if (emergingReport && row.emerging) return {
    what_changed: `“${emergingReport.title}” — ${emergingReport.source}.`,
    why_now: [row.emerging.significance, row.emerging.response_scope,
      "A quiet measured window does not establish that this information is unpriced or predict a later move."].join(" "),
    lead_report_id: emergingReport.report_id,
  };
  const significant = news.filter(n => usefulAttentionEvidence(row.beat_id, n));
  const significantNews = significant.length > 0 && (scores.news_significance ?? 0) >= .5;
  // Use the same development preference as the feed, then the original match strength.
  const preference = (n: AttentionAssessment["news"][number]) => developmentRank({
    development: developmentFor({ beat_id: row.beat_id, news, market }, n, now),
  });
  const report = [...(significantNews ? significant : !market ? news : [])].sort((a, b) =>
    preference(b) - preference(a) || b.identity * b.relevance * b.novelty * b.materiality - a.identity * a.relevance * a.novelty * a.materiality ||
    Date.parse(b.published_at) - Date.parse(a.published_at) || a.report_id.localeCompare(b.report_id))[0];
  const minutes = market ? rounded((Date.parse(market.window_end) - Date.parse(market.window_start)) / 60_000) : 0;
  const horizon = minutes === 60 ? "hour" : minutes > 0 && minutes % 60 === 0 ? `${minutes / 60}-hour window` : `${minutes}-minute window`;
  const period = `over the measured ${horizon}`;
  const change = market?.return_percent;
  const price = change == null ? "" : `${label} moved ${change > 0 ? "up " : change < 0 ? "down " : ""}${rounded(Math.abs(change))}% ${period}.`;
  const measurements: string[] = [];
  if (market) {
    if (market.relative_volume !== null && market.relative_volume >= 2)
      measurements.push(`${label} trading volume was ${rounded(market.relative_volume)} times its stated baseline ${period}.`);
    if (market.spread_bps !== null && market.spread_bps >= 15)
      measurements.push(`${label}'s observed quote spread was ${rounded(market.spread_bps)} basis points, flagging a liquidity watch.`);
    if (market.baseline_status === "ready" && market.residual_z !== null && Math.abs(market.residual_z) >= 2.5)
      measurements.push(`${label}'s adjusted move was ${rounded(Math.abs(market.residual_z))} deviations from its fitted baseline ${period}.`);
    // The listed-stock detector also qualifies relative moves below 0.75pp.
    if (market.relative_return_percent !== null && (Math.abs(market.relative_return_percent) >= .75 ||
        market.baseline_status === "ready" && market.residual_z !== null && Math.abs(market.residual_z) >= 2.5 && Math.abs(market.relative_return_percent) >= .2))
      measurements.push(`${label}'s relative or baseline-adjusted move was ${signed(market.relative_return_percent)} percentage points against its stated benchmark ${period}.`);
    if (market.volatility_ratio !== null && market.volatility_ratio >= 1.8)
      measurements.push(`${label}'s relative volatility was ${rounded(market.volatility_ratio)} times its stated baseline.`);
    if (market.acceleration_percent != null && Math.abs(market.acceleration_percent) >= .2)
      measurements.push(`${label}'s consecutive five-minute adjusted returns changed by ${signed(market.acceleration_percent)} percentage points.`);
  }
  const marketLead = measurements[0] ?? (price || (market ? `${label} has a market observation without a quantified price change.` : ""));
  const headline = report ? `“${report.title}” — ${report.source}.` : "";
  const what_changed = [headline, marketLead, price && marketLead !== price ? price : ""].filter(Boolean).join(" ");
  const descriptions: Record<AttentionAssessment["finding"], string> = {
    news_supported_move: "Jev assesses significant reporting and a consistent later market response. This supports investigating the connection; it does not establish a cause.",
    unexplained_move: "The market detector flagged this observation. Jev has not established a supported news explanation for it.",
    news_without_response: "Jev assesses significant reporting, but the complete post-report window shows no clear measured price response. This does not predict a later move.",
    conflicting_evidence: "Jev flags conflicting evidence in the checked reports or their aligned market response. The evidence does not establish which account is correct.",
    news_only: !market ? "Current market data is unavailable, so the response to this reporting is unknown." : "The available market evidence does not establish a distinct response to this reporting.",
    market_watch: "This is a market-data watch; a significant matching reported development has not been established.",
  };
  const judgment = (scores.meaningful ?? 0) >= .6 && (scores.current_attention ?? 0) >= .6
    ? "Jev rates the combined snapshot as meaningful and worth reviewing now."
    : "Jev's meaningful-development or current-attention assessment is limited; this remains a watch rather than a strong combined finding.";
  return { what_changed, why_now: [descriptions[finding], judgment, ...measurements.slice(0, 3)].join(" "), lead_report_id: report?.report_id ?? null };
}
