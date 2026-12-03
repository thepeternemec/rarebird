"use client";

import { useEffect, useState } from "react";
import { ArrowUpRight, Clock3 } from "lucide-react";
import { AttentionAssessmentFeedResponseSchema, type AttentionAssessmentFeedResponse } from "@rarebird/contracts";
import { API_BASE } from "./content";
import "./home-attention-preview.css";

const time = (value: string) => new Date(value).toLocaleString(undefined, { month: "short", day: "numeric", hour: "2-digit", minute: "2-digit", timeZoneName: "short" });
const excerpt = (text: string, limit: number) => {
  if (text.length <= limit) return text;
  const end = text.lastIndexOf(" ", limit);
  return text.slice(0, end > 0 ? end : limit) + "…";
};

/** Read-only excerpts from the same persisted assessments as the app, never sample signals. */
export function HomeAttentionPreviewPanel({ data, now, loading = false, failed = false }: {
  data: AttentionAssessmentFeedResponse | null; now: number; loading?: boolean; failed?: boolean;
}) {
  const current = !failed && data && data.status !== "unavailable" && Date.parse(data.valid_until) > now ? data : null;
  const rows = current?.ranking.filter(row => Date.parse(row.evaluated_at) <= now && Date.parse(row.expires_at) > now).slice(0, 3) ?? [];
  return <section className="ha-preview rb-home-width" aria-labelledby="home-attention-title" aria-busy={loading}>
    <header className="ha-header">
      <div><span className="rb-home-label rb-home-capsule">Live market attention</span><h2 id="home-attention-title">A reason to look closer.</h2><p>Current findings from the same feed people and agents use. Open one to inspect the full evidence.</p></div>
      <span className="ha-status" role="status">{loading ? "Reading the feed…" : failed || !current ? "Preview unavailable" : current.status === "partial" ? "Partial coverage" : current.status === "empty" || !rows.length ? "No current findings" : "Current findings"}</span>
    </header>
    {rows.length ? <ol className="ha-grid" aria-label="Current attention findings">{rows.map(row => {
      const href = `${row.asset === "crypto" ? "/app/crypto" : "/app/stocks"}?beat=${encodeURIComponent(row.beat_id)}`;
      return <li key={row.id}><article className="ha-card" data-assessment-id={row.id}>
        <header><div><span className="ha-asset-kind">{row.asset === "crypto" ? "Crypto" : "Stock"}</span><h3><a href={href}>{row.ticker}<span>{row.label}</span></a></h3></div><span className="ha-score">{row.attention_score.toFixed(1)}<small>attention /100</small></span></header>
        <span className="ha-finding">{row.finding.replaceAll("_", " ")}</span>
        <p className="ha-change">{excerpt(row.what_changed, 260)}</p>
        <dl><div><dt>Why now</dt><dd>{excerpt(row.why_now, 210)}</dd></div><div><dt>What would change this</dt><dd>{excerpt(row.invalidation, 210)}</dd></div></dl>
        <div className="ha-card-foot"><p className="ha-times"><Clock3 size={13} aria-hidden="true" /><span>Assessed <time dateTime={row.evaluated_at}>{time(row.evaluated_at)}</time><br />Expires <time dateTime={row.expires_at}>{time(row.expires_at)}</time></span></p>
          <p className="ha-source">{row.news.length ? <>Reporting: <a href={row.news[0]!.url} target="_blank" rel="noreferrer">{row.news[0]!.source}</a>{row.market ? " · market evidence attached" : " · market response unknown"}</> : <>Market evidence: {row.market ? <a href={row.market.source_url} target="_blank" rel="noreferrer">{row.market.source}</a> : "unavailable"}. No supported matching report in checked coverage.</>}</p>
          <a className="rb-home-text-link" href={href}>Inspect this finding <ArrowUpRight size={15} aria-hidden="true" /></a>
        </div>
      </article></li>;
    })}</ol> : <div className="ha-empty"><p>{loading ? "Reading saved market assessments. No model is called by this page." : failed || !current ? "The current preview could not be read. Open the app to check the feed and its coverage." : "No unexpired finding is available in this preview. Missing or partial coverage is not a quiet-market claim."}</p><a className="rb-home-text-link" href="/app/stocks">Explore the app <ArrowUpRight size={15} aria-hidden="true" /></a></div>}
    <footer className="ha-footer"><p>A bounded preview, not a full-market scan. Scores are investigation priorities, not probabilities or price forecasts.{current?.coverage.truncated ? " Assessment coverage is incomplete." : ""}</p><div><a href="/app/stocks">Explore stocks <ArrowUpRight size={14} aria-hidden="true" /></a><a href="/app/crypto">Explore crypto <ArrowUpRight size={14} aria-hidden="true" /></a></div></footer>
  </section>;
}

export default function HomeAttentionPreview() {
  const [data, setData] = useState<AttentionAssessmentFeedResponse | null>(null);
  const [loading, setLoading] = useState(true), [failed, setFailed] = useState(false), [now, setNow] = useState(0), [epoch, setEpoch] = useState(0);
  useEffect(() => {
    if (!data) return;
    const deadline = Math.min(Date.parse(data.valid_until), ...data.ranking.map(row => Date.parse(row.expires_at)).filter(at => at > Date.now()));
    const remaining = deadline - Date.now();
    if (remaining <= 0) return;
    const timer = window.setTimeout(() => setEpoch(n => n + 1), Math.min(remaining + 50, 2147483647));
    return () => clearTimeout(timer);
  }, [data]);
  useEffect(() => {
    let alive = true, active: AbortController | null = null;
    async function read() {
      if (document.hidden || active) return;
      const request = new AbortController(); active = request; setLoading(true);
      try {
        const response = await fetch(`${API_BASE}/v2/attention?limit=3`, { cache: "no-store", signal: AbortSignal.any([request.signal, AbortSignal.timeout(22000)]) });
        const result = AttentionAssessmentFeedResponseSchema.parse(await response.json());
        if (!response.ok) throw new Error("attention_preview_unavailable");
        if (alive && !request.signal.aborted) { setData(result); setFailed(false); }
      } catch { if (alive && !request.signal.aborted) { setData(null); setFailed(true); } }
      finally { active = null; if (alive) { setLoading(false); setNow(Date.now()); } }
    }
    void read();
    const poll = window.setInterval(read, 60000), clock = window.setInterval(() => setNow(Date.now()), 1000);
    document.addEventListener("visibilitychange", read);
    return () => { alive = false; active?.abort(); clearInterval(poll); clearInterval(clock); document.removeEventListener("visibilitychange", read); };
  }, [epoch]);
  return <HomeAttentionPreviewPanel data={data} now={now || Date.now()} loading={loading} failed={failed} />;
}
