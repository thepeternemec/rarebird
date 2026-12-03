"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { ArrowUpRight, Copy, ChevronLeft, ChevronRight } from "lucide-react";
import { EventFlowResponseSchema, type AssetEngineResponse, type CatalystRadar, type EventFlowResponse, type TypeSafeRecord } from "@rarebird/contracts";
import { traderEvidence, traderRoute, type TraderStory } from "@/lib/trader-evidence";
import type { LookupAsset } from "./landing-lookup-data";
import { mergeEvents, probability, sourceHref } from "./event-flow-data";
import TypeSafeActivity, { TypeSafeTrace } from "./typesafe-activity";
import { API_BASE } from "./content";
import { publicSnapshotUrl } from "@/lib/public-snapshot-url";
import { startVisiblePolling } from "@/lib/visible-polling";

export const traderTime = (value: string | null | undefined) => value && Number.isFinite(Date.parse(value))
  ? new Date(value).toLocaleString(undefined, { month: "short", day: "numeric", hour: "2-digit", minute: "2-digit", timeZoneName: "short" }) : "Not recorded";
const statusLabel = { accepted: "Matched", review: "Review match", excluded: "Excluded", unscored: "Not scored" };
const pageSize = 12;

export function TraderReportDetail({ story, ticker }: { story?: TraderStory; ticker: string }) {
  const row = story?.lead, topic = row?.topic;
  const pair = story?.relationships.find(pair => pair.status === "scored" && story.reports.some(report => report.id === pair.left_report_id)
    && story.reports.some(report => report.id === pair.right_report_id) && [pair.left_report_id, pair.right_report_id].includes(row?.id ?? ""));
  const pairReport = pair && story?.reports.find(report => report.id === (pair.left_report_id === row?.id ? pair.right_report_id : pair.left_report_id));
  const scored = topic?.status === "scored";
  return <aside className="tw-inspector" aria-label="Selected report data and metadata">
    <div className="tw-section-title"><h2>Report intelligence</h2><span>{topic ? topic.status : "Unscored"}</span></div>
    <div className="tw-score-grid">
      <div><span>Asset match · {ticker}</span><strong>{scored ? probability(topic.identity_probability) : "Not scored"}</strong></div>
      <div><span>Market relevance</span><strong>{scored ? probability(topic.relevance_probability) : "Not scored"}</strong></div>
      <div><span>Novelty</span><strong>{scored ? probability(topic.novelty_probability) : "Not scored"}</strong></div>
      <div><span>Materiality</span><strong>{scored ? probability(topic.materiality_probability) : "Not scored"}</strong></div>
      <div><span>Same development</span><strong>{pair ? probability(pair.same_event_probability) : "Not compared"}</strong></div>
      <div><span>Duplicate reporting</span><strong>{pair ? probability(pair.duplicate_probability) : "Not compared"}</strong></div>
    </div>
    <p className="tw-explanation">{pairReport ? `Pair comparison with ${pairReport.source}: ${pairReport.title}` : "Pair scores appear only when these specific sources have been compared."}</p>
    <p className="tw-model-note">Semantic judgments, not price forecasts or verified facts.</p>
    <div className="tw-section-title"><h2>Source & provenance</h2></div>
    {row ? <dl className="tw-metadata">
      <div><dt>Publisher</dt><dd>{row.source}</dd></div>
      <div><dt>Published</dt><dd>{traderTime(row.published_at)}</dd></div>
      <div><dt>Collected</dt><dd>{traderTime(row.first_seen_at)}</dd></div>
      <div><dt>Scored</dt><dd>{traderTime(topic?.scored_at)}</dd></div>
      <div><dt>Report ID</dt><dd className="tw-code">{row.id}</dd></div>
      <div><dt>Model</dt><dd className="tw-code">{topic?.model ?? "Not scored"}</dd></div>
      <div className="tw-metadata-wide"><dt>Evidence hash</dt><dd className="tw-code">{topic?.request_hash ?? "No completed judgment"}</dd></div>
      {pair && <div className="tw-metadata-wide"><dt>Pair model / evidence hash</dt><dd className="tw-code">{pair.model}<br />{pair.request_hash}</dd></div>}
    </dl> : <p className="tw-empty">Choose a headline to inspect its original source and scoring metadata.</p>}
    {row && sourceHref(row.url) && <a className="tw-source-link" href={row.url} target="_blank" rel="noopener noreferrer">Read original report <ArrowUpRight size={13} aria-hidden="true" /></a>}
    {story && story.reports.length > 1 && <div className="tw-related-sources"><span>Sources covering this development</span>{story.reports.map(report => <a key={report.id} href={sourceHref(report.url)} target="_blank" rel="noopener noreferrer">{report.source}<small>{traderTime(report.published_at)}</small></a>)}</div>}
    {topic?.market && <p className="tw-scoring-market">Market context at scoring: {topic.market.instrument ?? "unavailable"} · {topic.market.price_usd == null ? "No price" : `$${topic.market.price_usd.toLocaleString()}`} · {traderTime(topic.market.observed_at)}. This is separate from the latest quote above.</p>}
  </aside>;
}

export default function TraderEvidencePanel({ asset, revision }: { asset: LookupAsset; revision: number }) {
  const [raw, setRaw] = useState<AssetEngineResponse | null>(null);
  const [flow, setFlow] = useState<EventFlowResponse | null>(null);
  const [official, setOfficial] = useState<CatalystRadar | null>(null);
  const [officialState, setOfficialState] = useState("loading");
  const [rawState, setRawState] = useState("loading"), [scoreState, setScoreState] = useState("loading");
  const [selected, setSelected] = useState<string | null>(null), [page, setPage] = useState(0), [now, setNow] = useState(0);
  const [before, setBefore] = useState<string | null>(null), [olderLoading, setOlderLoading] = useState(false), [olderError, setOlderError] = useState(false);
  const [copied, setCopied] = useState(false);
  const [trace, setTrace] = useState<TypeSafeRecord | null>(null);
  const expanded = useRef(false);
  const [scoreBefore, setScoreBefore] = useState<string | null>(null);
  useEffect(() => {
    let alive = true, officialDueAt = 0;
    const stop = startVisiblePolling(async (signal, initial) => {
      setNow(Date.now());
      const latest = (path: string) => publicSnapshotUrl(API_BASE, path, initial && revision > 0);
      // Independent reads: a delayed scoring service must not hide current news.
      await Promise.allSettled([
        (async () => { try {
          const response = await fetch(latest(`/v2/asset-engine/feed?beat_id=${asset.beat_id}&limit=50`), { signal, credentials: "omit" });
          const data = await response.json() as AssetEngineResponse;
          if (!response.ok || data.asset?.beat_id !== asset.beat_id || !Array.isArray(data.headlines)) throw new Error();
          if (alive && !signal.aborted) { setRaw(previous => previous ? { ...data, headlines: [...new Map([...data.headlines, ...previous.headlines].map(row => [row.id, row])).values()] } : data);
            if (!expanded.current) setBefore(data.feed.next_before_id); setRawState("ready"); }
        } catch { if (alive) setRawState("error"); } })(),
        (async () => { try {
          const response = await fetch(latest(`/v2/events?beat_id=${asset.beat_id}&limit=50`), { signal, credentials: "omit" });
          const data = EventFlowResponseSchema.parse(await response.json());
          if (!response.ok || data.status === "unavailable") throw new Error();
          if (alive && !signal.aborted) { setFlow(previous => previous ? { ...data, events: mergeEvents(previous.events, data.events) } : data);
            if (!expanded.current) setScoreBefore(data.pagination.next_before); setScoreState("ready"); }
        } catch { if (alive) setScoreState("error"); } })(),
        (async () => { if (asset.asset !== "equity" || Date.now() < officialDueAt) return; try {
          const response = await fetch(latest(`/v2/catalysts?beat_id=${asset.beat_id}&limit=3`), { signal, credentials: "omit" });
          const data = await response.json() as CatalystRadar;
          if (!response.ok || !Array.isArray(data.coverage)) throw new Error();
          const unsupported = data.coverage.length > 0 && data.coverage.every(row => row.status === "unsupported");
          if (data.status === "unavailable" && !unsupported) throw new Error("official_coverage_unavailable");
          if (alive && !signal.aborted) {
            setOfficial(data); setOfficialState("ready");
            // Learn unsupported scope from the service, rather than duplicating its issuer list.
            officialDueAt = unsupported ? Infinity : Date.now() + 300000;
          }
        } catch { if (alive) setOfficialState("error"); } })(),
      ]);
    }, { intervalMs: 60000, timeoutMs: 20000 });
    return () => { alive = false; stop(); };
  }, [asset.beat_id, asset.asset, revision]);
  const evidence = useMemo(() => traderEvidence(asset.beat_id, raw?.headlines ?? [], flow, now), [asset.beat_id, raw, flow, now]);
  const currentPage = Math.min(page, Math.max(0, Math.ceil(evidence.stories.length / pageSize) - 1));
  const shown = evidence.stories.slice(currentPage * pageSize, (currentPage + 1) * pageSize);
  const chosen = evidence.stories.find(story => story.id === selected) ?? shown[0];
  const retainedCoverage = official?.coverage.find(row => row.beat_id === asset.beat_id);
  const checked = Date.parse(retainedCoverage?.checked_at ?? "");
  const coverage = retainedCoverage?.status === "fresh" && (officialState === "error" || !Number.isFinite(checked) || checked > now || now - checked >= 30 * 60000)
    ? { ...retainedCoverage, status: "stale" as const } : retainedCoverage;
  const filings = coverage?.snapshot?.filings ?? [];
  async function older() {
    if ((!before && !scoreBefore) || olderLoading) return;
    expanded.current = true;
    setOlderLoading(true); setOlderError(false);
    const results = await Promise.allSettled([
      (async () => {
        if (!before) return;
        const response = await fetch(`${API_BASE}/v2/asset-engine/feed?${new URLSearchParams({ beat_id: asset.beat_id, limit: "50", before_id: before })}`, { cache: "no-store", signal: AbortSignal.timeout(15000) });
        const data = await response.json() as AssetEngineResponse;
        if (!response.ok || data.asset?.beat_id !== asset.beat_id || !Array.isArray(data.headlines)) throw new Error();
        setRaw(previous => previous ? { ...previous, headlines: [...new Map([...previous.headlines, ...data.headlines].map(row => [row.id, row])).values()] } : data);
        setBefore(data.feed.next_before_id);
      })(),
      (async () => {
        if (!scoreBefore) return;
        const response = await fetch(`${API_BASE}/v2/events?${new URLSearchParams({ beat_id: asset.beat_id, limit: "50", before: scoreBefore })}`, { cache: "no-store", signal: AbortSignal.timeout(15000) });
        const data = EventFlowResponseSchema.parse(await response.json());
        if (!response.ok || data.status === "unavailable") throw new Error();
        setFlow(previous => previous ? { ...data, events: mergeEvents(previous.events, data.events) } : data);
        setScoreBefore(data.pagination.next_before);
      })(),
    ]);
    setOlderError(results.some(result => result.status === "rejected")); setOlderLoading(false);
  }
  return <div className="tw-evidence-grid">
    <section className="tw-news" aria-label={`${asset.label} reporting and TypeSafe judgments`}>
      <header className="tw-section-title"><h2>News & intelligence <span>{evidence.stories.length}</span></h2><button className="tw-quiet-button" type="button" onClick={async () => {
        try { await navigator.clipboard.writeText(JSON.stringify({ asset, feed: raw?.feed, processing: flow?.processing, evidence: evidence.stories, filings: coverage }, null, 2)); setCopied(true); window.setTimeout(() => setCopied(false), 2000); } catch { setCopied(false); }
      }}><Copy size={12} aria-hidden="true" />{copied ? "Copied" : "Copy data"}</button></header>
      <div className="tw-coverage-line" role="status"><span>{rawState === "error" ? "News refresh unavailable" : raw ? `${raw.feed.status} collection` : "Loading reporting…"}</span><span>{evidence.scored} scored · {evidence.excluded} excluded · {evidence.duplicates} copies consolidated</span></div>
      <div className="tw-news-columns" aria-hidden="true"><span>Reporting · latest 24h</span><span title="Asset identity">Ident</span><span title="Market relevance">Relev</span><span title="Novelty">Novel</span><span title="Materiality">Mater</span></div>
      <div className="tw-headlines">{shown.map(story => <button key={story.id} type="button" className="tw-headline" aria-pressed={!trace && chosen?.id === story.id} onClick={() => { setSelected(story.id); setTrace(null); }}>
        <span><span className="tw-headline-meta">{story.lead.source} · {traderTime(story.lead.published_at)}{story.reports.length > 1 && ` · ${story.reports.length} reports`}</span><strong>{story.lead.title}</strong><small>{statusLabel[traderRoute(story.lead.topic)]}</small></span>
        <span>{story.lead.topic?.status === "scored" ? probability(story.lead.topic.identity_probability) : "—"}</span><span>{story.lead.topic?.status === "scored" ? probability(story.lead.topic.relevance_probability) : "—"}</span><span>{story.lead.topic?.status === "scored" ? probability(story.lead.topic.novelty_probability) : "—"}</span><span>{story.lead.topic?.status === "scored" ? probability(story.lead.topic.materiality_probability) : "—"}</span>
      </button>)}{!shown.length && <div className="tw-empty"><strong>{rawState === "loading" ? "Loading the latest reporting" : rawState === "error" ? "Reporting is temporarily unavailable" : "No matching recent reporting"}</strong><p>Quotes and source coverage are shown independently. Missing scores remain unscored.</p></div>}</div>
      <footer className="tw-news-footer"><span>{evidence.stories.length ? `${currentPage * pageSize + 1}–${Math.min((currentPage + 1) * pageSize, evidence.stories.length)} of ${evidence.stories.length}` : "Latest 24 hours"}</span><div><button type="button" aria-label="Previous headlines" disabled={currentPage === 0} onClick={() => { setPage(currentPage - 1); setSelected(null); }}><ChevronLeft size={14} /></button><button type="button" aria-label="Next headlines" disabled={(currentPage + 1) * pageSize >= evidence.stories.length} onClick={() => { setPage(currentPage + 1); setSelected(null); }}><ChevronRight size={14} /></button>{(before || scoreBefore) && <button type="button" onClick={older} disabled={olderLoading}>{olderLoading ? "Loading…" : "Load older"}</button>}</div></footer>
      {olderError && <p role="status" className="tw-small-note">Older headlines could not be loaded. Try again.</p>}
      <div className="tw-processing"><span>Collected {traderTime(raw?.feed.last_success_at)}</span><span>{scoreState === "error" ? "Scoring refresh unavailable" : scoreState === "loading" ? "Checking stored judgments…" : flow?.processing.enabled ? `TypeSafe ${flow.processing.status} · ${flow.coverage.queued_jobs ?? 0} queued globally` : "TypeSafe processing unavailable"}</span></div>
      <TypeSafeActivity beatId={asset.beat_id} revision={revision} onSelect={setTrace} selectedId={trace?.id} />
      <section className="tw-official" aria-label={asset.asset === "equity" ? "Filings and fundamentals" : "Asset coverage"}>
        <div className="tw-section-title"><h2>{asset.asset === "equity" ? "Filings & fundamentals" : "Asset coverage"}</h2><span>{coverage?.status ?? (asset.asset === "equity" ? officialState === "error" || official?.status === "unavailable" ? "Unavailable" : officialState === "loading" ? "Checking coverage" : "Not covered" : "Crypto")}</span></div>
        {coverage?.snapshot?.comparisons.length ? <div className="tw-fundamentals">{coverage.snapshot.comparisons.map(item => <a key={item.metric} href={item.current.url} target="_blank" rel="noreferrer"><span>{item.label} · {item.period}</span><strong>${new Intl.NumberFormat("en-US", { notation: "compact" }).format(item.current.value)}</strong><small>{item.change_percent == null ? "Prior year unavailable" : `${item.change_percent.toFixed(1)}% vs prior year`} · {item.current.end}</small></a>)}</div> : <p className="tw-small-note">{asset.asset === "equity" ? "No current reported financial comparison in this asset’s coverage." : "Company filings do not apply. Market cap and volume are in the quote strip."}</p>}
        <div className="tw-filing-links">{filings.slice(0, 3).map(filing => <a key={filing.id} href={filing.url} target="_blank" rel="noreferrer">{filing.form} · {filing.filed_on}<ArrowUpRight size={11} /></a>)}</div>
      </section>
    </section>
    {trace ? <TypeSafeTrace record={trace} /> : <TraderReportDetail story={chosen} ticker={asset.ticker} />}
  </div>;
}
