"use client";
import { useEffect, useState } from "react";
import Link from "next/link";
import { AttentionAssessmentFeedResponseSchema, type AttentionAssessmentFeedResponse } from "@rarebird/contracts";
import { workspaceAssetHref } from "@/lib/workspace-links";
import { API_BASE } from "./content";
import "./market-spotlight.css";
const time = (value: string) => new Date(value).toLocaleString(undefined, { month: "short", day: "numeric", hour: "2-digit", minute: "2-digit", timeZoneName: "short" });

export function MarketSpotlightPanel({ data, now, failed = false, loading = false, asset = "equity" }: {
  data: AttentionAssessmentFeedResponse | null; now: number; failed?: boolean; loading?: boolean; asset?: "equity" | "crypto";
}) {
  const usable = !failed && data && Date.parse(data.valid_until) > now && data.status !== "unavailable" ? data : null;
  const rows = usable?.ranking.filter(row => row.asset === asset && Date.parse(row.evaluated_at) <= now && Date.parse(row.expires_at) > now) ?? [];
  return <section className="ms-panel" aria-label="Market attention" aria-busy={loading}>
    <header><div><h2>Market attention <span>{asset === "crypto" ? "Crypto" : "Stocks"}</span></h2><p>Shared asset-level Jev assessments · market observations and reporting</p></div><span role="status">{loading ? "Reading…" : failed ? "Refresh unavailable" : usable ? usable.status : "No current snapshot"}</span></header>
    {usable ? <>
      <ol className="ms-assessments" aria-label="Assets ranked for investigation">{rows.map((row, index) => <li key={row.id} className="ms-assessment">
        <div className="ms-assessment-heading"><Link href={workspaceAssetHref(row.beat_id)} scroll={false}><span>#{index + 1}</span> <strong>{row.ticker}</strong> {row.label}</Link><span>{row.attention_score.toFixed(1)}<small>attention /100</small></span></div>
        <p className="ms-change">{row.what_changed}</p><p><strong>Why now:</strong> {row.why_now}</p>
        <p><strong>What would change this:</strong> {row.invalidation}</p>
        <p className="ms-assessment-meta">{row.finding.replaceAll("_", " ")} · Assessed {time(row.evaluated_at)} · Expires <time dateTime={row.expires_at}>{time(row.expires_at)}</time></p>
        <details className="ms-method"><summary>Evidence and model provenance</summary>
          {row.market && <p>Market: {row.market.return_percent === null ? "Return unavailable" : `${row.market.return_percent > 0 ? "+" : ""}${row.market.return_percent.toFixed(2)}% observed return`} · {time(row.market.window_start)}–{time(row.market.window_end)} · {row.market.scope}. <a href={row.market.source_url} target="_blank" rel="noreferrer">{row.market.source}</a></p>}
          {row.news.map(report => <p key={report.report_id}><a href={report.url} target="_blank" rel="noreferrer">{report.title}</a> · {report.source} · {time(report.published_at)}</p>)}
          <p>News coverage: {row.news_coverage}</p><p>Assessment {row.id} · {row.jev.model} · evidence hash {row.input_hash} · request hash {row.jev.request_hash}</p>
          {row.limitations.map(text => <p key={text}>{text}</p>)}
        </details>
      </li>)}</ol>
      {!rows.length && <p className="ms-empty">No current persisted assessment in covered {asset === "crypto" ? "crypto" : "stock"} evidence. This is not proof that nothing happened.</p>}
      <p className="ms-coverage">{usable.coverage.evaluated_assets}/{usable.coverage.candidate_assets} candidate assets assessed · {usable.coverage.market_assets} with market observations · {usable.coverage.news_assets} with reporting · worker {usable.coverage.worker_status}{usable.coverage.truncated ? " · truncated coverage" : ""}</p>
      <details className="ms-method"><summary>Coverage and limitations</summary><p>A heuristic investigation ranking, not a probability, forecast or trading recommendation. The same persisted assessment is used by ASK RAREBIRD and rarebird_attention. Reading never runs Jev.</p>{usable.limitations.map(text => <p key={text}>{text}</p>)}</details>
    </> : <p className="ms-empty">{loading ? "Reading persisted asset assessments…" : "A current assessment snapshot is unavailable. Missing or expired coverage cannot establish that nothing deserves attention."}</p>}
  </section>;
}
export default function MarketSpotlight({ asset, revision }: { asset: "equity" | "crypto"; revision: number }) {
  const [data, setData] = useState<AttentionAssessmentFeedResponse | null>(null), [failed, setFailed] = useState(false), [loading, setLoading] = useState(true), [now, setNow] = useState(0), [epoch, setEpoch] = useState(0);
  useEffect(() => {
    if (!data) return;
    const deadline = Math.min(Date.parse(data.valid_until), ...data.ranking.map(row => Date.parse(row.expires_at)).filter(at => at > Date.now()));
    const remaining = deadline - Date.now(); if (remaining <= 0) return;
    const timer = window.setTimeout(() => setEpoch(n => n + 1), Math.min(remaining + 50, 2147483647)); return () => clearTimeout(timer);
  }, [data]);
  useEffect(() => {
    let alive = true, active: AbortController | null = null;
    setData(null); setFailed(false); setLoading(true);
    async function read() {
      if (document.hidden || active) return;
      const request = new AbortController(); active = request; setLoading(true);
      try {
        const response = await fetch(`${API_BASE}/v2/attention?asset=${asset}&limit=10`, { cache: "no-store", signal: AbortSignal.any([request.signal, AbortSignal.timeout(22000)]) });
        const result = AttentionAssessmentFeedResponseSchema.parse(await response.json());
        if (!response.ok || result.ranking.some(row => row.asset !== asset)) throw new Error();
        if (alive && !request.signal.aborted) { setData(result); setFailed(false); }
      } catch { if (alive && !request.signal.aborted) { setFailed(true); setData(null); } }
      finally { active = null; if (alive) { setLoading(false); setNow(Date.now()); } }
    }
    void read(); const timer = window.setInterval(read, 60000), clock = window.setInterval(() => setNow(Date.now()), 1000); document.addEventListener("visibilitychange", read);
    return () => { alive = false; active?.abort(); clearInterval(timer); clearInterval(clock); document.removeEventListener("visibilitychange", read); };
  }, [asset, revision, epoch]);
  return <MarketSpotlightPanel data={data} now={now || Date.now()} asset={asset} failed={failed} loading={loading} />;
}
