"use client";
import { useEffect, useRef, useState } from "react";
import type { AttentionAssessment, AttentionAssessmentFeedResponse } from "@rarebird/contracts";
import { HomeAttentionPreviewPanel } from "./home-attention-preview";
import { useAttentionFeed } from "./use-attention-feed";
import "./market-spotlight.css";
const time = (value: string) => new Date(value).toLocaleString(undefined, { month: "short", day: "numeric", hour: "2-digit", minute: "2-digit", timeZoneName: "short" });

/** Full stored evidence stays available on demand, not in every scrolling block. */
export function AttentionAssessmentDetail({ assessment: row, onClose }: { assessment: AttentionAssessment; onClose: () => void }) {
  const detail = useRef<HTMLElement>(null);
  useEffect(() => { detail.current?.focus({ preventScroll: true }); detail.current?.scrollIntoView({ block: "nearest" }); }, [row.id]);
  return <section ref={detail} tabIndex={-1} className="ms-detail" aria-label="Attention assessment details" onKeyDown={event => { if (event.key === "Escape") { event.stopPropagation(); onClose(); } }}>
    <header><h3>{row.ticker} · {row.label}</h3><button type="button" onClick={onClose}>Close finding</button></header>
    <p className="ms-change">{row.what_changed}</p><dl><div><dt>Why now</dt><dd>{row.why_now}</dd></div><div><dt>What would change this</dt><dd>{row.invalidation}</dd></div></dl>
    <p className="ms-assessment-meta">{row.finding.replaceAll("_", " ")} · {row.attention_score.toFixed(1)} attention /100 · Assessed {time(row.evaluated_at)} · Expires <time dateTime={row.expires_at}>{time(row.expires_at)}</time></p>
    <details className="ms-method"><summary>Evidence and model provenance</summary>
      {row.market && <p>Market: {row.market.return_percent === null ? "Return unavailable" : `${row.market.return_percent > 0 ? "+" : ""}${row.market.return_percent.toFixed(2)}% observed return`} · {time(row.market.window_start)}–{time(row.market.window_end)} · {row.market.scope}. <a href={row.market.source_url} target="_blank" rel="noreferrer">{row.market.source}</a></p>}
      {row.news.map(report => <p key={report.report_id}><a href={report.url} target="_blank" rel="noreferrer">{report.title}</a> · {report.source} · {time(report.published_at)}</p>)}
      <p>News coverage: {row.news_coverage}</p><p>Assessment {row.id} · {row.jev.model} · evidence hash {row.input_hash} · request hash {row.jev.request_hash}</p>
      {row.limitations.map(text => <p key={text}>{text}</p>)}
    </details>
  </section>;
}

export function MarketSpotlightPanel({ data, now, failed = false, loading = false, asset = "equity" }: {
  data: AttentionAssessmentFeedResponse | null; now: number; failed?: boolean; loading?: boolean; asset?: "equity" | "crypto";
}) {
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const panel = useRef<HTMLElement>(null);
  const usable = !failed && data && Date.parse(data.valid_until) > now && data.status !== "unavailable" ? data : null;
  const selected = usable?.ranking.find(row => row.id === selectedId && row.asset === asset && Date.parse(row.evaluated_at) <= now && Date.parse(row.expires_at) > now);
  function close() {
    const original = Array.from(panel.current?.querySelectorAll<HTMLElement>("[data-assessment-id]") ?? []).find(element => element.dataset.assessmentId === selectedId);
    setSelectedId(null); original?.querySelector<HTMLButtonElement>(".ha-details")?.focus({ preventScroll: true });
  }
  return <section ref={panel} id="market-attention" className="ms-panel" aria-label="Market attention" aria-busy={loading}>
    <HomeAttentionPreviewPanel data={data} now={now} failed={failed} loading={loading} workspaceAsset={asset} onInspect={row => setSelectedId(row.id)} />
    {selected && <AttentionAssessmentDetail assessment={selected} onClose={close} />}
    {usable && <>
      <p className="ms-coverage">{usable.coverage.evaluated_assets}/{usable.coverage.candidate_assets} candidate assets assessed · {usable.coverage.market_assets} with market observations · {usable.coverage.news_assets} with reporting · worker {usable.coverage.worker_status}{usable.coverage.truncated ? " · truncated coverage" : ""}</p>
      <details className="ms-method"><summary>Coverage and limitations</summary><p>A heuristic investigation ranking, not a probability, forecast or trading recommendation. The workspace and rarebird_attention read the same persisted assessments. Reading never runs Jev.</p>{usable.limitations.map(text => <p key={text}>{text}</p>)}</details>
    </>}
  </section>;
}
export default function MarketSpotlight({ asset, revision }: { asset: "equity" | "crypto"; revision: number }) {
  return <MarketSpotlightPanel {...useAttentionFeed(asset, revision)} asset={asset} />;
}
