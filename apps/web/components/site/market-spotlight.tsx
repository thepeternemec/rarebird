"use client";

import { NewsDiscoveryDetail, newsDiscoveryKey } from "./news-discoveries";
import { useEffect, useRef, useState } from "react";
import ShareDiscovery from "./share-discovery";
import type { AttentionAssessment, AttentionAssessmentFeedResponse } from "@rarebird/contracts";
import { HomeAttentionPreviewPanel, emergingStatus, marketResponseLabel } from "./home-attention-preview";
import { useAttentionFeed } from "./use-attention-feed";
import "./market-spotlight.css";
const time = (value: string) => new Date(value).toLocaleString(undefined, { month: "short", day: "numeric", hour: "2-digit", minute: "2-digit", timeZoneName: "short" });

const score = (value: number | null | undefined) => value == null ? "Unknown" : String(value);
const timestamp = (value: string | null | undefined) => value ? time(value) : "Unknown";
const latency = (value: number | null | undefined) => value == null ? "Unknown" : `${(value / 1000).toLocaleString(undefined, { maximumFractionDigits: 3 })} s`;
type Emerging = NonNullable<AttentionAssessment["emerging"]>;
type Evidence = Emerging["context"]["report"];

function EmergingReport({ report }: { report: Evidence }) {
  return <div className="ms-emerging-report"><p><a href={report.url} target="_blank" rel="noreferrer">{report.title}</a> · {report.source} · {report.source_kind} source</p>
    <p>Published {timestamp(report.published_at)} · Collected {timestamp(report.known_at)}</p>
    {report.excerpt ? <blockquote>{report.excerpt}</blockquote> : <p>Source excerpt: Explicitly missing. Only headline metadata is available; no full-text claim is implied.</p>}
  </div>;
}

function EmergingEvidence({ event, assessedAt }: { event: Emerging; assessedAt: string }) {
  const materiality = event.materiality == null ? "Unknown" : `${event.materiality}/4 · ${["routine", "minor", "meaningful", "major", "transformational"][event.materiality] ?? "between rubric levels"}`;
  return <section className="ms-emerging" aria-label="Emerging evidence">
    <h4>Emerging evidence</h4>
    <p>{emergingStatus(event)} · {event.qualifies ? "Qualifying" : "Nonqualifying"} · Response: {marketResponseLabel(event.market_response)}</p>
    <p>{event.significance}</p>
    <dl>
      <div><dt>New information</dt><dd>{score(event.new_information)}</dd></div>
      <div><dt>Changed expectations</dt><dd>{score(event.changed_expectations)}</dd></div>
      <div><dt>Materiality</dt><dd>{materiality}. Rubric: 0 routine · 1 minor · 2 meaningful · 3 major · 4 transformational.</dd></div>
      <div><dt>Mechanism</dt><dd>{event.mechanism.replaceAll("_", " ")}</dd></div>
      <div><dt>Evidence support</dt><dd>{score(event.evidence_support)} · Judgments are not probabilities of price outcomes.</dd></div>
      <div><dt>Checkpoint</dt><dd>{event.checkpoint ?? "None / unknown"}{event.checkpoint_id && <> · {event.checkpoint_id}</>}</dd></div>
      <div><dt>Market response scope</dt><dd>{event.response_scope || "Unknown"}. A quiet measured window does not establish that information is unpriced.</dd></div>
      <div><dt>Publication → collection → assessment</dt><dd>Published {timestamp(event.context.report.published_at)} → Collected {timestamp(event.context.report.known_at)} → Assessed {timestamp(assessedAt)}<br />Publication → collection: {latency(event.latency.publication_to_collection_ms)} · Collection → assessment: {latency(event.latency.collection_to_assessment_ms)} · Publication → assessment: {latency(event.latency.publication_to_assessment_ms)}</dd></div>
    </dl>
    <h5>Source evidence</h5><EmergingReport report={event.context.report} />
    <h5>Earlier reports</h5><p>Prior coverage: {event.context.prior_coverage}</p>
    {event.context.earlier_reports.length ? event.context.earlier_reports.map(report => <EmergingReport key={report.report_id} report={report} />) : <p>Earlier reports: Unknown / not supplied. This is not proof of a first report.</p>}
    <h5>Expectations baseline</h5>
    {event.context.expectations.length ? event.context.expectations.map(item => <p key={item.id}><a href={item.source_url} target="_blank" rel="noreferrer">{item.text}</a> · Known {timestamp(item.known_at)}</p>) : <p>Unknown — no expectations baseline supplied.</p>}
    <h5>Known milestones</h5>
    {event.context.milestones.length ? event.context.milestones.map(item => <p key={item.id}><a href={item.source_url} target="_blank" rel="noreferrer">{item.text}</a> · Known {timestamp(item.known_at)} · Scheduled {timestamp(item.scheduled_at)}</p>) : <p>None / unknown</p>}
    {event.limitations.map(text => <p key={text}>{text}</p>)}
  </section>;
}

/** Full stored evidence stays available on demand, not in every scrolling block. */
export function AttentionAssessmentDetail({ assessment: row, onClose }: { assessment: AttentionAssessment; onClose: () => void }) {
  const detail = useRef<HTMLElement>(null);
  useEffect(() => { detail.current?.focus({ preventScroll: true }); detail.current?.scrollIntoView({ block: "nearest" }); }, [row.id]);
  return <section ref={detail} tabIndex={-1} className="ms-detail" aria-label="Attention assessment details" onKeyDown={event => { if (event.key === "Escape") { event.stopPropagation(); onClose(); } }}>
    <header><h3>{row.ticker} · {row.label}</h3><button type="button" onClick={onClose}>Close finding</button></header>
    <ShareDiscovery asset={row} assessment={row} />
    <p className="ms-change">{row.what_changed}</p><dl><div><dt>Why now</dt><dd>{row.why_now}</dd></div><div><dt>What would change this</dt><dd>{row.invalidation}</dd></div></dl>
    <p className="ms-assessment-meta">{row.finding.replaceAll("_", " ")} · {row.attention_score.toFixed(1)} attention /100 · Assessed {time(row.evaluated_at)} · Expires <time dateTime={row.expires_at}>{time(row.expires_at)}</time></p>
    {row.emerging && <EmergingEvidence event={row.emerging} assessedAt={row.evaluated_at} />}
    <details className="ms-method"><summary>Evidence and model provenance</summary>
      {row.market && <><p>Market: {row.market.return_percent === null ? "Return unavailable" : `${row.market.return_percent > 0 ? "+" : ""}${row.market.return_percent.toFixed(2)}% observed return`} · {time(row.market.window_start)}–{time(row.market.window_end)} · {row.market.scope}. <a href={row.market.source_url} target="_blank" rel="noreferrer">{row.market.source}</a></p><p>24-hour return context: {row.market.context_24h_return_percent == null ? "Unavailable" : `${row.market.context_24h_return_percent.toFixed(2)}%`} · Baseline: {row.market.baseline_status} · Relative return: {score(row.market.relative_return_percent)} · Residual z: {score(row.market.residual_z)} · Relative volume: {score(row.market.relative_volume)} · Volatility ratio: {score(row.market.volatility_ratio)} · Spread bps: {score(row.market.spread_bps)}</p></>}
      {row.news.map(report => <p key={report.report_id}><a href={report.url} target="_blank" rel="noreferrer">{report.title}</a> · {report.source} · {time(report.published_at)} · Original scores: identity {score(report.identity)}, relevance {score(report.relevance)}, novelty {score(report.novelty)}, materiality {score(report.materiality)}</p>)}
      <p>News coverage: {row.news_coverage}</p><p>Assessment {row.id} · {row.jev.model} · evidence hash {row.input_hash} · request hash {row.jev.request_hash} · request ID {row.jev.request_id ?? "Unknown"}</p>
      <p>Original Jev scores: meaningful {score(row.jev.scores.meaningful)} · current attention {score(row.jev.scores.current_attention)} · news significance {score(row.jev.scores.news_significance)} · market support {score(row.jev.scores.market_support)} · contradiction {score(row.jev.scores.contradiction)}</p>
      {row.limitations.map(text => <p key={text}>{text}</p>)}
    </details>
  </section>;
}

export function MarketSpotlightPanel({ data, now, failed = false, loading = false, asset = "equity" }: {
  data: AttentionAssessmentFeedResponse | null; now: number; failed?: boolean; loading?: boolean; asset?: "equity" | "crypto";
}) {
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [selectedNewsId, setSelectedNewsId] = useState<string | null>(null);
  const panel = useRef<HTMLElement>(null);
  const usable = !failed && data && Date.parse(data.valid_until) > now && data.status !== "unavailable" ? data : null;
  const selected = usable?.ranking.find(row => row.id === selectedId && row.asset === asset && Date.parse(row.evaluated_at) <= now && Date.parse(row.expires_at) > now);
  const selectedNews = usable?.news_discoveries?.find(row => newsDiscoveryKey(row) === selectedNewsId && row.asset === asset
    && Date.parse(row.report.published_at) <= now && Date.parse(row.expires_at) > now);
  function closeNews() {
    const original = Array.from(panel.current?.querySelectorAll<HTMLElement>("[data-news-id]") ?? []).find(element => element.dataset.newsId === selectedNewsId);
    setSelectedNewsId(null); original?.querySelector<HTMLButtonElement>(".ha-details")?.focus({ preventScroll: true });
  }
  function close() {
    const original = Array.from(panel.current?.querySelectorAll<HTMLElement>("[data-assessment-id]") ?? []).find(element => element.dataset.assessmentId === selectedId);
    setSelectedId(null); original?.querySelector<HTMLButtonElement>(".ha-details")?.focus({ preventScroll: true });
  }
  return <section ref={panel} id="market-attention" className="ms-panel" aria-label="Market attention" aria-busy={loading}>
    <HomeAttentionPreviewPanel data={data} now={now} failed={failed} loading={loading} workspaceAsset={asset} onInspect={row => { setSelectedId(row.id); setSelectedNewsId(null); }} onNewsInspect={row => { setSelectedNewsId(newsDiscoveryKey(row)); setSelectedId(null); }} />
    {selectedNews && <NewsDiscoveryDetail row={selectedNews} onClose={closeNews} />}
    {selected && <AttentionAssessmentDetail assessment={selected} onClose={close} />}
    {usable && <>
      <p className="ms-coverage">{usable.coverage.evaluated_assets}/{usable.coverage.candidate_assets} candidate assets assessed · {usable.coverage.market_assets} with market observations · {usable.coverage.news_assets} with reporting · worker {usable.coverage.worker_status}{usable.coverage.truncated ? " · truncated coverage" : ""}</p>
      {usable.evaluation && <details className="ms-method ms-evaluation"><summary>Prospective tracking summary</summary>
        <p>Tracking started: {timestamp(usable.evaluation.tracking_started_at)} · Bounded retained window: {usable.evaluation.retention_days} days · Same candidate set, qualifying and nonqualifying entries.</p>
        {usable.evaluation.scope === "all_assets" && <p>Global all-assets summary, not filtered to this workspace or selected asset · Snapshot as of {timestamp(usable.evaluation.as_of)}. Computed by the background worker, not by this page.</p>}
        <p>Entries: {usable.evaluation.entries} · Qualifying: {usable.evaluation.qualifying} · Nonqualifying: {usable.evaluation.nonqualifying}</p>
        <p>Initial all-event cohort — Outcomes observed: {usable.evaluation.outcomes.observed} · Pending: {usable.evaluation.outcomes.pending} · Missing: {usable.evaluation.outcomes.missing}</p>
        {usable.evaluation.qualified_outcomes && <p>First-qualification cohort — Outcomes observed: {usable.evaluation.qualified_outcomes.observed} · Pending: {usable.evaluation.qualified_outcomes.pending} · Missing: {usable.evaluation.qualified_outcomes.missing}. References and outcome clocks start at first qualification, not an earlier rejected assessment.</p>}
        {usable.evaluation.ranking_comparison && <p>Top-{usable.evaluation.ranking_comparison.top_n} ranking comparison · Same evaluated batch only · Raw incumbent score versus contextual qualifier priority, before age discount · Paired entries: {usable.evaluation.ranking_comparison.paired_entries} · Censored entries: {usable.evaluation.ranking_comparison.censored_entries}. Mean paired ranking lead: {usable.evaluation.ranking_comparison.paired_entries > 0 ? latency(usable.evaluation.ranking_comparison.mean_lead_time_ms) : "Unknown"}. Only paired, uncensored entries contribute; positive means Emerging reached this batch’s top ranking sooner. This is not a public-information lead measurement.</p>}
        {usable.evaluation.false_alert_reviews && <p>False-alert reviews — Reviewed: {usable.evaluation.false_alert_reviews.reviewed} · Labeled false alerts: {usable.evaluation.false_alert_reviews.false_alerts} · Unreviewed: {usable.evaluation.false_alert_reviews.unreviewed}.{usable.evaluation.false_alert_reviews.reviewed === 0 && <> No reviewed labels; no rate available.</>}</p>}
        <p>Prospective observations only. Unlabeled or pending entries do not establish predictive performance or trading results.</p>
      </details>}
      <details className="ms-method"><summary>Coverage and limitations</summary><p>A heuristic investigation ranking, not a probability, forecast or trading recommendation. The workspace and rarebird_attention read the same persisted assessments. Reading never runs Jev.</p>{usable.limitations.map(text => <p key={text}>{text}</p>)}</details>
    </>}
  </section>;
}
export default function MarketSpotlight({ asset, revision }: { asset: "equity" | "crypto"; revision: number }) {
  return <MarketSpotlightPanel {...useAttentionFeed(asset, revision)} asset={asset} />;
}
