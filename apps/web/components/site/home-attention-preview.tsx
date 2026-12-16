"use client";

import { NewsDiscoveryBlock } from "./news-discoveries";
import ShareDiscovery from "./share-discovery";
import { useEffect, useState } from "react";
import { ArrowUpRight, Clock3, Pause, Play } from "lucide-react";
import type { AttentionAssessment, AttentionAssessmentFeedResponse, AttentionNewsDiscovery } from "@rarebird/contracts";
import { useAttentionFeed } from "./use-attention-feed";
import "./home-attention-preview.css";

const time = (value: string) => new Date(value).toLocaleTimeString(undefined, { hour: "2-digit", minute: "2-digit", timeZoneName: "short" });
const excerpt = (text: string, limit: number) => {
  if (text.length <= limit) return text;
  const end = text.lastIndexOf(" ", limit);
  return text.slice(0, end > 0 ? end : limit) + "…";
};

type Emerging = NonNullable<AttentionAssessment["emerging"]>;

/** Never infer an early event from a quiet price, a legacy finding, or a missing response. */
export function emergingStatus(event: Emerging): string {
  if (event.qualifies === true && event.status === "emerging" && event.market_response === "no_significant_response_observed") return "Emerging";
  if (event.status === "insufficient_evidence") return "Insufficient evidence";
  return event.qualifies ? "New development" : "Not qualifying";
}
export function marketResponseLabel(response: Emerging["market_response"]): string {
  return response === "no_significant_response_observed" ? "No significant response observed" : response === "reaction_underway" ? "Reaction underway" : "Unknown";
}

function AttentionBlock({ row, now, duplicate = false, onInspect }: { row: AttentionAssessment; now: number; duplicate?: boolean; onInspect?: (row: AttentionAssessment) => void }) {
  const href = `${row.asset === "crypto" ? "/app/crypto" : "/app/stocks"}?beat=${encodeURIComponent(row.beat_id)}#asset-window`;
  // Visual copies remain clickable, but never duplicate the keyboard or screen-reader list.
  const tabIndex = duplicate ? -1 : undefined;
  const event = row.emerging;
  const plainDevelopment = event?.qualifies === true;
  const report = event?.qualifies ? event.context.report : row.lead_report_id === undefined ? row.news[0] : row.news.find(n => n.report_id === row.lead_report_id);
  const changedAt = row.discovery?.changed_at;
  const continuing = changedAt && now - Date.parse(changedAt) >= 30 * 60_000;
  const discovery = !changedAt ? null : continuing ? "Ongoing watch" : row.discovery?.reason === "new_reporting" ? "New reporting" : row.discovery?.reason === "market_change" ? "Market changed" : "Recently observed";
  return <article className={`ha-card${plainDevelopment ? " ha-development" : ""}`} data-assessment-id={duplicate ? undefined : row.id}>
    <header><h3><a className="ha-open" href={href} tabIndex={tabIndex} aria-label={`Open ${row.ticker} ${row.label} price and news`}>{row.ticker}<span>{row.label}</span></a></h3>{!plainDevelopment && <span className="ha-score">{row.attention_score.toFixed(1)}<small>attention /100</small></span>}</header>
    <p className="ha-finding" title={changedAt ? `Evidence changed ${new Date(changedAt).toLocaleString()}` : undefined}>{event ? <>{emergingStatus(event)} · </> : discovery && <>{discovery} · </>}{row.asset === "crypto" ? "Crypto" : "Stock"}{!event && <> · {row.finding.replaceAll("_", " ")}</>}</p>
    <p className="ha-change">{excerpt(row.what_changed, 155)}</p>
    {plainDevelopment && <p className="ha-significance" title={event.significance}>{event.significance}</p>}
    {event && <p className="ha-response">Response: {marketResponseLabel(event.market_response)}</p>}
    <p className="ha-source">{report ? <a href={report.url} target="_blank" rel="noreferrer" tabIndex={tabIndex} title={`Published ${new Date(report.published_at).toLocaleString()}`}>{report.source}</a> : row.market ? <><a href={row.market.source_url} target="_blank" rel="noreferrer" tabIndex={tabIndex}>{row.market.source}</a> · No supported news match</> : "Market evidence unavailable"}</p>
    <footer><span className="ha-times" title={`Assessed ${new Date(row.evaluated_at).toLocaleString()}`}><Clock3 size={12} aria-hidden="true" />Expires <time dateTime={row.expires_at}>{time(row.expires_at)}</time></span><span className="ha-actions"><ShareDiscovery asset={row} assessment={row} tabIndex={tabIndex} compact />{onInspect && <button type="button" className="ha-details" tabIndex={tabIndex} onClick={() => onInspect(row)}>Details</button>}<a className="ha-inspect" href={href} tabIndex={tabIndex} aria-label={`Open ${row.ticker} asset window`}>Open <ArrowUpRight size={13} aria-hidden="true" /></a></span></footer>
  </article>;
}

/** A compact, looping view of real saved findings. No synthetic assets or model calls. */
export function HomeAttentionPreviewPanel({ data, now, loading = false, failed = false, workspaceAsset, onInspect, onNewsInspect }: {
  data: AttentionAssessmentFeedResponse | null; now: number; loading?: boolean; failed?: boolean;
  workspaceAsset?: "equity" | "crypto"; onInspect?: (row: AttentionAssessment) => void; onNewsInspect?: (row: AttentionNewsDiscovery) => void;
}) {
  const [paused, setPaused] = useState(false);
  const [run, setRun] = useState<{ active_until: string | null; message: string | null }>({ active_until: null, message: null });
  const [starting, setStarting] = useState(false);
  useEffect(() => {
    if (!workspaceAsset) return;
    fetch("/api/run").then(r => r.json()).then(b => setRun({ active_until: b.active_until, message: null })).catch(() => {});
  }, [workspaceAsset]);
  const startRun = async () => {
    setStarting(true);
    try {
      const response = await fetch("/api/run", { method: "POST" });
      const body = await response.json();
      setRun({
        active_until: body.active_until ?? null,
        message: body.refresh?.status === "disabled" ? "Live collection is paused. Data will not update right now." : body.active_until ? "Collecting live data…" : "Could not start the live run.",
      });
    } catch {
      setRun({ active_until: null, message: "Could not start the live run." });
    } finally {
      setStarting(false);
    }
  };
  const current = !failed && data && data.status !== "unavailable" && Date.parse(data.valid_until) > now ? data : null;
  const assessments = current?.ranking.filter(row => (!workspaceAsset || row.asset === workspaceAsset && (row.market?.unusual === true || row.emerging?.qualifies === true)) && Date.parse(row.evaluated_at) <= now && Date.parse(row.expires_at) > now).slice(0, workspaceAsset ? 10 : 3) ?? [];
  const news = current ? (current.news_discoveries ?? []).filter(row => (!workspaceAsset || row.asset === workspaceAsset)
    && Date.parse(row.report.published_at) <= now && Date.parse(row.expires_at) > now
    && !assessments.some(assessment => assessment.beat_id === row.beat_id && (assessment.emerging?.qualifies ? assessment.emerging.report_id
      : assessment.lead_report_id === undefined ? assessment.news[0]?.report_id : assessment.lead_report_id) === row.report.report_id)) : [];
  type Entry = { kind: "assessment"; row: AttentionAssessment } | { kind: "news"; row: AttentionNewsDiscovery };
  const rows: Entry[] = [];
  // Preserve order within each source; alternate them without comparing different score scales.
  for (let i = 0; i < Math.max(assessments.length, news.length); i++) {
    if (news[i]) rows.push({ kind: "news", row: news[i]! });
    if (assessments[i]) rows.push({ kind: "assessment", row: assessments[i]! });
  }
  if (!workspaceAsset) rows.splice(3);
  // Each group must span the viewport; pad only with clearly hidden visual copies.
  // Longer app feeds keep every original finding instead of repeating only the first six.
  const loopRows = rows.length ? Array.from({ length: Math.max(6, rows.length) }, (_, index) => rows[index % rows.length]!) : [];
  const Container = workspaceAsset ? "div" : "section";
  const inspect = onInspect ? (row: AttentionAssessment) => { setPaused(true); onInspect(row); } : undefined;
  const inspectNews = onNewsInspect ? (row: AttentionNewsDiscovery) => { setPaused(true); onNewsInspect(row); } : undefined;
  const entryKey = (entry: Entry) => entry.kind === "news" ? `news:${entry.row.beat_id}:${entry.row.report.report_id}` : entry.row.id;
  const block = (entry: Entry, duplicate: boolean) => entry.kind === "news"
    ? <NewsDiscoveryBlock row={entry.row} duplicate={duplicate} onInspect={inspectNews} />
    : <AttentionBlock row={entry.row} now={now} duplicate={duplicate} onInspect={inspect} />;
  return <Container className={`ha-preview ${workspaceAsset ? "ha-workspace" : "rb-home-width"}`} aria-labelledby={workspaceAsset ? undefined : "home-attention-title"} aria-busy={loading}>
    <header className="ha-header">
      <div><span className="ha-eyebrow rb-home-label rb-home-capsule">{workspaceAsset ? workspaceAsset === "crypto" ? "Crypto attention" : "Stock attention" : "Live market attention"}</span><h2 id={workspaceAsset ? "workspace-attention-title" : "home-attention-title"}>{workspaceAsset ? "Market attention" : "Market attention. In motion."}</h2><p>{workspaceAsset ? "News discoveries and market moves, together. Selected with TypeSafe AI." : "Findings assessed with TypeSafe AI. New and materially changed evidence leads; ongoing watches remain available."}</p></div>
      <div className="ha-controls"><span className="ha-status" role="status">{loading ? "Reading the feed…" : failed || !current ? "Preview unavailable" : current.status === "partial" ? "Partial coverage" : current.status === "empty" || !rows.length ? "No current findings" : "Current findings"}</span>
        {rows.length > 0 && <button type="button" className="ha-motion-toggle" aria-label={paused ? "Resume attention feed" : "Pause attention feed"} aria-pressed={paused} onClick={() => setPaused(value => !value)}>{paused ? <Play size={14} aria-hidden="true" /> : <Pause size={14} aria-hidden="true" />}<span>{paused ? "Resume" : "Pause"}</span></button>}
      </div>
    </header>
    {rows.length ? <div className="ha-marquee" data-paused={paused ? "true" : "false"}>
      <div className="ha-track" style={{ animationDuration: `${loopRows.length * 10}s` }}>
        <ol className="ha-group" aria-label="Current attention findings">{loopRows.map((row, index) => <li key={`${entryKey(row)}:${index}`} className={index >= rows.length ? "ha-repeat" : undefined} aria-hidden={index >= rows.length ? true : undefined}>{block(row, index >= rows.length)}</li>)}</ol>
        <ol className="ha-group ha-group-copy" aria-hidden="true">{loopRows.map((row, index) => <li key={`${entryKey(row)}:copy:${index}`}>{block(row, true)}</li>)}</ol>
      </div>
    </div> : <div className="ha-empty"><p>{loading ? "Reading saved market assessments. No model is called by this page." : failed || !current ? "The current preview could not be read. Open the app to check the feed and its coverage." : workspaceAsset ? "No qualifying measured moves or developments in this saved scan. News discoveries do not require a price move. Missing or partial coverage is not a quiet-market claim." : "No unexpired finding is available in this preview. Missing or partial coverage is not a quiet-market claim."}</p>{workspaceAsset ? run.active_until ? <p className="ha-run-note">Live data window until {time(run.active_until)}</p> : <button type="button" className="ha-run-start" onClick={startRun} disabled={starting}>{starting ? "Starting…" : "Start one-hour live run"}</button> : <a className="rb-home-text-link" href="/app/stocks">Explore the app <ArrowUpRight size={15} aria-hidden="true" /></a>}{run.message && <p className="ha-run-note">{run.message}</p>}</div>}
    <footer className="ha-footer"><p>{rows.length > 0 ? `Looping ${rows.length} current finding${rows.length === 1 ? "" : "s"}. ` : ""}A bounded preview, not a full-market scan. Scores are priorities, not probabilities or price forecasts.</p><div><a href="/app/stocks">Stocks <ArrowUpRight size={14} aria-hidden="true" /></a><a href="/app/crypto">Crypto <ArrowUpRight size={14} aria-hidden="true" /></a></div></footer>
  </Container>;
}

export default function HomeAttentionPreview() {
  return <HomeAttentionPreviewPanel {...useAttentionFeed()} />;
}
