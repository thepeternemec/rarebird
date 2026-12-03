"use client";

import { useEffect, useState } from "react";
import { ArrowUpRight, Clock3, Pause, Play } from "lucide-react";
import { AttentionAssessmentFeedResponseSchema, type AttentionAssessment, type AttentionAssessmentFeedResponse } from "@rarebird/contracts";
import { API_BASE } from "./content";
import "./home-attention-preview.css";

const time = (value: string) => new Date(value).toLocaleTimeString(undefined, { hour: "2-digit", minute: "2-digit", timeZoneName: "short" });
const excerpt = (text: string, limit: number) => {
  if (text.length <= limit) return text;
  const end = text.lastIndexOf(" ", limit);
  return text.slice(0, end > 0 ? end : limit) + "…";
};

function AttentionBlock({ row, duplicate = false }: { row: AttentionAssessment; duplicate?: boolean }) {
  const href = `${row.asset === "crypto" ? "/app/crypto" : "/app/stocks"}?beat=${encodeURIComponent(row.beat_id)}`;
  // Visual copies remain clickable, but never duplicate the keyboard or screen-reader list.
  const tabIndex = duplicate ? -1 : undefined;
  return <article className="ha-card" data-assessment-id={duplicate ? undefined : row.id}>
    <header><h3><a href={href} tabIndex={tabIndex}>{row.ticker}<span>{row.label}</span></a></h3><span className="ha-score">{row.attention_score.toFixed(1)}<small>attention /100</small></span></header>
    <p className="ha-finding">{row.asset === "crypto" ? "Crypto" : "Stock"} · {row.finding.replaceAll("_", " ")}</p>
    <p className="ha-change">{excerpt(row.what_changed, 155)}</p>
    <p className="ha-source">{row.news.length ? <a href={row.news[0]!.url} target="_blank" rel="noreferrer" tabIndex={tabIndex} title={`Published ${new Date(row.news[0]!.published_at).toLocaleString()}`}>{row.news[0]!.source}</a> : row.market ? <><a href={row.market.source_url} target="_blank" rel="noreferrer" tabIndex={tabIndex}>{row.market.source}</a> · No supported news match</> : "Market evidence unavailable"}</p>
    <footer><span className="ha-times" title={`Assessed ${new Date(row.evaluated_at).toLocaleString()}`}><Clock3 size={12} aria-hidden="true" />Expires <time dateTime={row.expires_at}>{time(row.expires_at)}</time></span><a className="ha-inspect" href={href} tabIndex={tabIndex}>Inspect <ArrowUpRight size={13} aria-hidden="true" /></a></footer>
  </article>;
}

/** A compact, looping view of real saved findings. No synthetic assets or model calls. */
export function HomeAttentionPreviewPanel({ data, now, loading = false, failed = false }: {
  data: AttentionAssessmentFeedResponse | null; now: number; loading?: boolean; failed?: boolean;
}) {
  const [paused, setPaused] = useState(false);
  const current = !failed && data && data.status !== "unavailable" && Date.parse(data.valid_until) > now ? data : null;
  const rows = current?.ranking.filter(row => Date.parse(row.evaluated_at) <= now && Date.parse(row.expires_at) > now).slice(0, 3) ?? [];
  // Six compact blocks fill even the widest landing viewport throughout the loop.
  // Extra blocks are explicitly visual copies of these same (at most three) findings.
  const loopRows = rows.length ? Array.from({ length: 6 }, (_, index) => rows[index % rows.length]!) : [];
  return <section className="ha-preview rb-home-width" aria-labelledby="home-attention-title" aria-busy={loading}>
    <header className="ha-header">
      <div><span className="rb-home-label rb-home-capsule">Live market attention</span><h2 id="home-attention-title">Market attention. In motion.</h2><p>Live findings assessed with TypeSafe AI. Open a block for the evidence, why now and what would change it.</p></div>
      <div className="ha-controls"><span className="ha-status" role="status">{loading ? "Reading the feed…" : failed || !current ? "Preview unavailable" : current.status === "partial" ? "Partial coverage" : current.status === "empty" || !rows.length ? "No current findings" : "Current findings"}</span>
        {rows.length > 0 && <button type="button" className="ha-motion-toggle" aria-label={paused ? "Resume attention feed" : "Pause attention feed"} aria-pressed={paused} onClick={() => setPaused(value => !value)}>{paused ? <Play size={14} aria-hidden="true" /> : <Pause size={14} aria-hidden="true" />}<span>{paused ? "Resume" : "Pause"}</span></button>}
      </div>
    </header>
    {rows.length ? <div className="ha-marquee" data-paused={paused ? "true" : "false"}>
      <div className="ha-track">
        <ol className="ha-group" aria-label="Current attention findings">{loopRows.map((row, index) => <li key={`${row.id}:${index}`} className={index >= rows.length ? "ha-repeat" : undefined} aria-hidden={index >= rows.length ? true : undefined}><AttentionBlock row={row} duplicate={index >= rows.length} /></li>)}</ol>
        <ol className="ha-group ha-group-copy" aria-hidden="true">{loopRows.map((row, index) => <li key={`${row.id}:copy:${index}`}><AttentionBlock row={row} duplicate /></li>)}</ol>
      </div>
    </div> : <div className="ha-empty"><p>{loading ? "Reading saved market assessments. No model is called by this page." : failed || !current ? "The current preview could not be read. Open the app to check the feed and its coverage." : "No unexpired finding is available in this preview. Missing or partial coverage is not a quiet-market claim."}</p><a className="rb-home-text-link" href="/app/stocks">Explore the app <ArrowUpRight size={15} aria-hidden="true" /></a></div>}
    <footer className="ha-footer"><p>{rows.length > 0 ? `Looping ${rows.length} current finding${rows.length === 1 ? "" : "s"}. ` : ""}A bounded preview, not a full-market scan. Scores are priorities, not probabilities or price forecasts.</p><div><a href="/app/stocks">Stocks <ArrowUpRight size={14} aria-hidden="true" /></a><a href="/app/crypto">Crypto <ArrowUpRight size={14} aria-hidden="true" /></a></div></footer>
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
