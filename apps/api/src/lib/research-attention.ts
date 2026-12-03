import type { AttentionAssessment, AttentionAssessmentFeedResponse, Beat, ResearchEvidence, ResearchResponse } from "@rarebird/contracts";
import { readAttentionAssessments } from "./attention-assessment-store.js";

/** Match the attention task, not every question mentioning a price, risk or company. */
export function asksAboutAttention(question: string): boolean {
  if (/\b(?:yesterday|last (?:week|month|year)|historical|in 20\d\d)\b/i.test(question)) return false;
  if (/\b(?:invalidat\w*|reassess\w*)\b.{0,80}\b(?:assessment|finding|flag\w*|attention)\b|\b(?:assessment|finding)\b.{0,80}\b(?:invalidat\w*|reassess\w*)\b|\b(?:current|attention|stored|latest) assessment\b/i.test(question)) return true;
  return /\b(?:deserv\w*|warrant\w*|need\w*|worth|newly)\b.{0,45}\b(?:attention|investigat\w*|watch\w*)\b|\bwhy\b.{0,70}\b(?:flagged|on (?:the |your )?(?:watchlist|radar)|attention)\b|\b(?:what|which)\b.{0,40}\b(?:investigate|watch)\b.{0,15}\b(?:now|today|next)\b/i.test(question);
}
/** A shortlist request overrides ambient workspace selection, unlike a question about this assessment. */
export function asksForBroadAttention(question: string): boolean {
  return asksAboutAttention(question) && /\b(?:what|which)\b/i.test(question)
    && /\b(?:deserv\w*|warrant\w*|investigat\w*|watch|newly)\b/i.test(question)
    && !/\b(?:this|it|selected|invalidat\w*|assessment)\b/i.test(question);
}
export function asksForAssetAssessment(question: string, assets?: Beat[]): boolean {
  if (/\b(?:compare|versus|vs|yesterday|last (?:week|month|year)|historical|in 20\d\d)\b/i.test(question)) return false;
  if (asksAboutAttention(question)) return true;
  if (assets?.length) {
    // Only an unqualified current-context question may substitute the shared assessment.
    // Removing exact resolved aliases leaves topic-specific questions outside this branch.
    let rest = question.toLowerCase().replace(/[’']/g, "");
    const aliases = assets.flatMap(asset => [asset.label, asset.ticker, ...asset.keywords]).sort((a, b) => b.length - a.length);
    for (const alias of aliases) {
      const escaped = alias.toLowerCase().replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
      rest = rest.replace(new RegExp(`\\b${escaped}\\b`, "g"), " ");
    }
    rest = rest.replace(/[?!.]/g, "").replace(/\b(?:now|today|currently|please)\b/g, "").replace(/\s+/g, " ").trim();
    return /^(?:what(?:s| is)? (?:happening|going on|changed)(?: (?:with|for|at))?|what changed(?: (?:with|for|at))?|why (?:is|are) (?:moving|up|down)|current (?:outlook|assessment)(?: for)?)$/.test(rest);
  }
  return /\b(?:what(?:'s| is)? (?:happening|going on|changed)|why (?:is|are) .{0,60}(?:moving|up|down)|what changed|current (?:outlook|assessment))\b/i.test(question);
}

type Read = typeof readAttentionAssessments;
export async function questionAssessments(question: string, assets: Beat[], read: Read = readAttentionAssessments, now = Date.now()): Promise<{ assessments: AttentionAssessment[]; feeds: AttentionAssessmentFeedResponse[] }> {
  const assetClass = /\bcrypto(?:currency)?|coins?|tokens?\b/i.test(question) ? "crypto" : /\bstocks?|equities\b/i.test(question) ? "equity" : undefined;
  const queries = assets.length ? assets.map(asset => ({ beat_id: asset.beat_id, limit: 1 })) : [{ ...(assetClass ? { asset: assetClass } : {}), limit: 5 }];
  const results = await Promise.allSettled(queries.map(query => read(query)));
  const feeds = results.flatMap(result => result.status === "fulfilled" ? [result.value] : []);
  const ids = new Set(assets.map(asset => asset.beat_id));
  const assessments = feeds.filter(feed => feed.status !== "unavailable" && Date.parse(feed.valid_until) > now).flatMap(feed => feed.ranking)
    .filter(item => (!ids.size || ids.has(item.beat_id)) && Date.parse(item.evaluated_at) <= now && Date.parse(item.expires_at) > now);
  return { assessments: [...new Map(assessments.map(item => [item.beat_id, item])).values()], feeds };
}

const bounded = (text: string, limit: number) => {
  if (text.length <= limit) return text;
  const end = text.lastIndexOf(" ", limit - 1);
  return text.slice(0, end > 0 ? end : limit - 1) + "…";
};

/** Reuse saved prose, with bounded presentation excerpts; full original assessments remain structured. No inference. */
export function assessmentResearchResponse(base: ResearchResponse, assessments: AttentionAssessment[], feeds: AttentionAssessmentFeedResponse[], now = Date.now()): ResearchResponse {
  const evidence: ResearchEvidence[] = assessments.flatMap(item => [
    ...item.news.map(report => ({ id: `assessment:${item.id}:news:${report.report_id}`, beat_id: item.beat_id, kind: "report" as const,
      text: report.title, source: report.source, url: report.url, observed_at: report.published_at,
      freshness: now - Date.parse(report.published_at) <= 86400000 ? "fresh" as const : "stale" as const })),
    ...(item.market ? [{ id: `assessment:${item.id}:market:${item.market.id}`, beat_id: item.beat_id, kind: "measurement" as const,
      text: `${item.label}: ${item.market.return_percent === null ? "return unavailable" : `${item.market.return_percent}% observed return`}; window ${item.market.window_start} to ${item.market.window_end}. Scope: ${item.market.scope}.`,
      source: item.market.source, url: item.market.source_url, observed_at: item.market.observed_at,
      freshness: Date.parse(item.market.expires_at) > now ? "fresh" as const : "stale" as const }] : []),
  ]);
  const reasoning = assessments.flatMap(item => {
    const ids = evidence.filter(e => e.beat_id === item.beat_id).map(e => e.id).slice(0, 6);
    return ids.length ? [{ kind: "interpretation" as const, claim: bounded(item.why_now, 500), evidence_ids: ids }] : [];
  });
  const partial = feeds.some(feed => feed.status !== "ready") || !feeds.length || assessments.length === 0;
  return { ...base, status: assessments.length ? partial ? "partial" : "ready" : "partial", method: assessments.length ? "reasoned" : "evidence_only",
    message: assessments.length ? null : "No current persisted attention assessment is available in the covered evidence. This does not mean nothing happened; missing, expired or partial coverage cannot establish that.",
    answer: assessments.length ? { answer: bounded(assessments.slice(0, 3).map(item => /\binvalidat\w*|\breassess\w*/i.test(base.question) ? `${item.label}: ${item.invalidation}` : `${item.label}: ${item.what_changed} ${item.why_now}`).join(" "), 820) + " Review the stored assessment for complete evidence and limits.", reasoning: reasoning.slice(0, 5),
      unknowns: [...new Set(assessments.flatMap(item => item.limitations))].slice(0, 6).map(text => bounded(text, 300)),
      next_checks: assessments.slice(0, 4).map(item => bounded(`${item.label}: ${item.invalidation} Expires ${new Date(item.expires_at).toLocaleString("en-GB", { timeZone: "UTC" })} UTC.`, 300)) } : null,
    assets: assessments.map(item => ({ beat_id: item.beat_id, ticker: item.ticker, label: item.label, asset: item.asset, news_status: item.news.length ? "fresh" : "unavailable", market_status: item.market && Date.parse(item.market.expires_at) > now ? "fresh" : "unavailable", reports_scanned: item.news.length, coverage_truncated: feeds.some(feed => feed.coverage.truncated), limitations: item.limitations })),
    candidates: [], evidence, attention_assessments: assessments,
    limitations: [...new Set([...feeds.flatMap(feed => feed.limitations), ...assessments.flatMap(item => item.limitations), "Persisted asset-level semantic assessment, not verified causality, a price forecast or a trading instruction. Reads never invoke inference."])],
    flow: [...base.flow, { step: "Read shared persisted asset assessments", status: assessments.length ? "complete" : "limited" }],
  };
}
