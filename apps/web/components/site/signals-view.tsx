"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { ArrowUpRight, ListFilter, RefreshCw, Search, Sparkles, X } from "lucide-react";
import { AttentionAssessmentFeedResponseSchema, type AttentionAssessmentFeedResponse } from "@rarebird/contracts/attention-assessment";
import { publicSnapshotUrl } from "@/lib/public-snapshot-url";
import { workspaceAssetHref } from "@/lib/workspace-links";
import { collectedPredictionEvidence, predictionAttentionStories, predictionCandidates, predictionMarketHref, type PredictionEvidence, type PredictionMarket } from "@/lib/prediction-evidence";
import { PredictionAttentionFeed } from "./prediction-attention-feed";
import { traderTime } from "./trader-evidence-panel";
import "./trader-workspace.css";
import "./trader-refresh.css";
import "./signals-view.css";

type Judge = {
  model: string; request_hash: string; cached: boolean; summary: string; generated_at?: string;
  results: {
    headlines: { report_id?: string; title: string; relevance: number; exact_market_match: number }[];
    materiality?: { label: string } | null; confidence?: { label: string } | null;
    direction?: { value: string; outcome?: string } | null;
  };
};
const analyses = new Map<string, Judge>();
const pendingAnalyses = new Map<string, Promise<Judge>>();
const pct = (value: number | null | undefined) => value == null || !Number.isFinite(value) ? "—" : `${Math.round(value * 1000) / 10}%`;
const money = (value: number | null) => value == null ? "—" : new Intl.NumberFormat("en-US", { style: "currency", currency: "USD", notation: "compact", maximumFractionDigits: 1 }).format(value);
const move = (value: number | null) => value == null ? "Unavailable" : `${value > 0 ? "+" : ""}${(value * 100).toFixed(1)} pp`;
const storyKey = (row: PredictionEvidence) => `${row.beat_id}:${row.report_id}`;
const analysisKey = (market: PredictionMarket, stories: PredictionEvidence[]) => JSON.stringify([market, stories]);

export default function SignalsView() {
  const [markets, setMarkets] = useState<PredictionMarket[]>([]);
  const [feed, setFeed] = useState<AttentionAssessmentFeedResponse | null>(null);
  const [marketState, setMarketState] = useState("loading");
  const [feedState, setFeedState] = useState("loading");
  const [now, setNow] = useState(0);
  const [revision, setRevision] = useState(0);
  const [query, setQuery] = useState("");
  const [mode, setMode] = useState("auto");
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [requestedReport, setRequestedReport] = useState<{ id: string; request: number } | null>(null);
  const [assetsOpen, setAssetsOpen] = useState(false);
  useEffect(() => {
    const q = new URLSearchParams(window.location.search).get("q")?.trim().slice(0, 80);
    if (q) { setQuery(q); setMode("all"); }
  }, []);
  useEffect(() => {
    const controller = new AbortController();
    setMarketState("loading"); setFeedState("loading"); setNow(Date.now());
    fetch("/api/markets", { signal: controller.signal }).then(async response => {
      if (!response.ok) throw new Error();
      const body = await response.json();
      if (!Array.isArray(body.markets)) throw new Error();
      setMarkets(body.markets); setMarketState("ready");
    }).catch(() => { if (!controller.signal.aborted) { setMarkets([]); setMarketState("error"); } });
    // This is the same persisted attention + accepted reporting used by stocks/crypto.
    // One cached read on entry/manual refresh; never a crawl or model request.
    fetch(publicSnapshotUrl("/api", "/v2/attention?limit=50"), { signal: controller.signal, credentials: "omit" }).then(async response => {
      if (!response.ok) throw new Error();
      const body = AttentionAssessmentFeedResponseSchema.parse(await response.json());
      setFeed(body); setFeedState(body.status === "unavailable" ? "error" : "ready"); setNow(Date.now());
    }).catch(() => { if (!controller.signal.aborted) { setFeed(null); setFeedState("error"); } });
    return () => controller.abort();
  }, [revision]);
  // Re-render at expiry without polling the server or leaving expired scores visible.
  useEffect(() => {
    if (!feed) return;
    const deadlines = [feed.valid_until, ...feed.ranking.flatMap(row => [row.expires_at, ...row.news.map(n => new Date(Date.parse(n.published_at) + 43_200_000).toISOString())]), ...(feed.news_discoveries ?? []).flatMap(row => [row.expires_at, new Date(Date.parse(row.report.published_at) + 43_200_000).toISOString()])];
    const next = Math.min(...deadlines.map(Date.parse).filter(at => at > now));
    if (!Number.isFinite(next)) return;
    const timer = window.setTimeout(() => setNow(Date.now()), Math.max(0, next - Date.now() + 1));
    return () => window.clearTimeout(timer);
  }, [feed, now]);
  useEffect(() => {
    if (!assetsOpen) return;
    const escape = (event: KeyboardEvent) => { if (event.key === "Escape") setAssetsOpen(false); };
    document.addEventListener("keydown", escape); return () => document.removeEventListener("keydown", escape);
  }, [assetsOpen]);
  const evidence = useMemo(() => collectedPredictionEvidence(feed, now || Date.now()), [feed, now]);
  const rows = useMemo(() => markets.map(market => ({ market, stories: predictionCandidates(market, evidence) })).sort((a, b) => Number(b.stories.length > 0) - Number(a.stories.length > 0) || Math.max(0, ...b.stories.map(s => s.attention?.score ?? 0)) - Math.max(0, ...a.stories.map(s => s.attention?.score ?? 0)) || (b.market.volume_24h ?? 0) - (a.market.volume_24h ?? 0)), [markets, evidence]);
  const newsRows = rows.filter(row => row.stories.length);
  const attentionStories = useMemo(() => predictionAttentionStories(rows, evidence), [rows, evidence]);
  const activeMode = mode === "auto" ? newsRows.length ? "news" : "all" : mode;
  const visible = rows.filter(row => (activeMode === "all" || row.stories.length) && `${row.market.question} ${row.stories.map(s => s.title).join(" ")}`.toLowerCase().includes(query.toLowerCase()));
  const selected = rows.find(row => row.market.id === selectedId) ?? newsRows[0] ?? rows[0];
  const choose = (id: string) => { setSelectedId(id); setAssetsOpen(false); setRequestedReport(null); };
  const openCandidate = (id: string, reportId: string) => {
    setSelectedId(id); setAssetsOpen(false);
    setRequestedReport(previous => ({ id: reportId, request: (previous?.request ?? 0) + 1 }));
  };
  return <div className="tw-terminal prediction-terminal">
    <div className="tw-command">
      <div className="tw-workspace-label"><span className="tw-live-dot" />Prediction markets</div>
      <label className="prediction-search"><Search size={16} aria-hidden="true" /><input aria-label="Search prediction markets" placeholder="Search markets" value={query} onChange={event => setQuery(event.target.value)} /></label>
      <button className="tw-assets-trigger" aria-label="Choose market" aria-expanded={assetsOpen} aria-controls="prediction-market-list" onClick={() => setAssetsOpen(!assetsOpen)}><ListFilter size={14} /><span>Markets</span></button>
      <button className="tw-refresh" onClick={() => setRevision(r => r + 1)} aria-label="Refresh"><RefreshCw size={14} /><span>Refresh</span></button>
    </div>
    <PredictionAttentionFeed stories={attentionStories} feedState={feedState} marketState={marketState} onOpen={openCandidate} />
    <div className="tw-layout">
      {assetsOpen && <button className="tw-sheet-backdrop" aria-label="Close market list" onClick={() => setAssetsOpen(false)} />}
      <aside id="prediction-market-list" className="tw-watchlist" data-open={assetsOpen || undefined} aria-label="Prediction market list">
        <div className="tw-watchlist-tabs"><button className="tw-sheet-close" aria-label="Close market list" onClick={() => setAssetsOpen(false)}><X size={14} /></button><button aria-pressed={activeMode === "news"} onClick={() => setMode("news")}>With news</button><button aria-pressed={activeMode === "all"} onClick={() => setMode("all")}>All markets</button></div>
        <div className="tw-list-label"><span>QUESTION</span><span>FIRST OUTCOME</span></div>
        <div className="tw-list" data-lenis-prevent>{visible.map(({ market: m, stories }) => <div className="tw-list-row" data-selected={selected?.market.id === m.id} key={m.id}><button className="prediction-market-choice" aria-pressed={selected?.market.id === m.id} onClick={() => choose(m.id)}><span><strong>{m.question}</strong><small>{stories.length ? `${stories.length} collected report candidates` : "No collected news candidate"}</small></span><span><b>{pct(m.outcomes[0]?.price)}</b><small>{m.outcomes[0]?.name}</small></span></button></div>)}
          {!visible.length && <div className="tw-empty">{marketState === "loading" ? "Loading markets…" : marketState === "error" ? "Markets unavailable. Refresh to retry." : activeMode === "news" ? "No collected-news candidates in this snapshot. Browse All markets; we do not fill gaps with unrelated RSS headlines." : "No markets match this search."}</div>}
        </div><div className="tw-watchlist-foot">{newsRows.length} with news / {markets.length} markets · Topic matches only</div>
      </aside>
      {selected ? <MarketResearch key={analysisKey(selected.market, selected.stories)} market={selected.market} stories={selected.stories} feedState={feedState} requestedReport={requestedReport} /> : <div className="tw-asset-window"><div className="tw-empty">{marketState === "error" ? "Polymarket is unavailable. Stored news remains independent." : <span className="rb-loading-mark">Loading prediction market workspace…</span>}</div></div>}
    </div>
    <footer className="tw-statusbar"><span>Source-linked reporting</span><span>Reading and selecting never runs AI</span><span>A price move alone cannot confirm a story’s impact</span></footer>
  </div>;
}

function MarketResearch({ market: m, stories, feedState, requestedReport }: { market: PredictionMarket; stories: PredictionEvidence[]; feedState: string; requestedReport: { id: string; request: number } | null }) {
  const key = analysisKey(m, stories);
  const [judge, setJudge] = useState<Judge | null>(() => analyses.get(key) ?? null);
  const [selectedStory, setSelectedStory] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const research = useRef<HTMLElement>(null);
  useEffect(() => {
    if (!requestedReport) return;
    const report = stories.find(row => row.report_id === requestedReport.id);
    if (!report) return;
    setSelectedStory(storyKey(report));
    research.current?.focus({ preventScroll: true });
    research.current?.scrollIntoView({ block: "start" });
  }, [requestedReport, stories]);
  const story = stories.find(row => storyKey(row) === selectedStory) ?? stories[0];
  const fit = (row: PredictionEvidence) => judge?.results.headlines.find(h => h.report_id === row.report_id);
  async function analyze() {
    if (!stories.length || busy || judge) return;
    if (stories.some(row => Date.parse(row.expires_at) <= Date.now() || Date.parse(row.published_at) + 43_200_000 <= Date.now())) { setError("This evidence expired. Refresh the saved feed before checking market fit."); return; }
    setBusy(true); setError(null);
    try {
      let request = pendingAnalyses.get(key);
      if (!request) {
        request = fetch("/api/markets/judge", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ market: { id: m.id, question: m.question.slice(0, 500), description: m.description?.slice(0, 1500), resolution_truncated: (m.description?.length ?? 0) > 1500, outcomes: m.outcomes, price_change_1d: m.price_change_1d, best_bid: m.best_bid, best_ask: m.best_ask, volume_24h: m.volume_24h, end_date: m.end_date, price_state: "snapshot" }, headlines: stories.map(row => ({ ...row, title: row.title.slice(0, 300) })) }) }).then(async response => {
          const body = await response.json();
          if (!response.ok) throw new Error(body.error ?? "unavailable");
          analyses.set(key, body); if (analyses.size > 30) analyses.delete(analyses.keys().next().value!);
          return body as Judge;
        });
        pendingAnalyses.set(key, request);
      }
      setJudge(await request);
    } catch (failure) { setError(failure instanceof Error && failure.message === "daily_cap_reached" ? "Daily analysis cap reached. Reading stored evidence is still available." : "Market-fit analysis unavailable. No verified match is claimed. Try again later."); }
    finally { pendingAnalyses.delete(key); setBusy(false); }
  }
  const matched = judge?.results.headlines.filter(h => h.relevance >= .65 && h.exact_market_match >= .65).length ?? 0;
  return <article ref={research} tabIndex={-1} className="tw-asset-window" aria-label="Selected prediction market">
    <header className="tw-asset-heading"><div className="tw-asset-monogram" aria-hidden="true">PM</div><div className="prediction-title"><div className="tw-asset-name"><h1>{m.question}</h1><small>Polymarket</small></div><p>{m.outcomes[0]?.name ?? "First outcome"} · Odds snapshot · Not a price forecast</p></div><div className="tw-main-price"><strong>{pct(m.outcomes[0]?.price)}</strong><span className="tw-move" data-direction={m.price_change_1d == null || m.price_change_1d === 0 ? "flat" : m.price_change_1d > 0 ? "up" : "down"}>{move(m.price_change_1d)}</span><small>First outcome · past 24h</small></div></header>
    <dl className="tw-market-stats">
      <Stat label="Volume · 24h" value={money(m.volume_24h)} note="Polymarket turnover" /><Stat label="Bid / ask" value={`${pct(m.best_bid)} / ${pct(m.best_ask)}`} note="First-outcome range" /><Stat label="Collected reports" value={String(stories.length)} note="Accepted asset evidence candidates" /><Stat label="Exact market fit" value={judge ? `${matched} AI-linked` : "Not checked"} note="Separate from asset attention" /><Stat label="News response" value="Not measured" note="Needs timestamped before/after odds" />
    </dl>
    <div className="tw-measurement-note"><span>{judge?.summary ?? (stories.length ? "Stories match the topic. Use “Check market fit” to compare them with the resolution rules." : "No related reports for this question. Check the resolution rules below.")}</span></div>
    <div className="tw-evidence-grid">
      <section className="tw-news" aria-label="Collected news and market-fit judgments">
        <header className="tw-section-title"><h2>News & intelligence <span>{stories.length}</span></h2><button className="tw-quiet-button" onClick={analyze} disabled={busy || !stories.length || !!judge}><Sparkles size={12} />{busy ? "Checking…" : judge ? "Market fit checked" : "Check market fit"}</button></header>
        <div className="tw-coverage-line"><span>Shared collected feed · accepted asset evidence</span><span>{judge ? `${matched} resolution matches` : "Market fit not checked"}</span></div>
        <div className="tw-news-columns prediction-news-columns" aria-hidden="true"><span>Reporting · latest 12h</span><span>Fit</span><span>Novel</span><span>Mater</span></div>
        <div className="tw-headlines">{stories.map(row => { const result = fit(row); const linked = result && result.relevance >= .65 && result.exact_market_match >= .65; return <button className="tw-headline prediction-headline" key={storyKey(row)} aria-pressed={storyKey(story ?? row) === storyKey(row)} onClick={() => setSelectedStory(storyKey(row))}><span><span className="tw-headline-meta">{row.source} · {row.ticker} · {traderTime(row.published_at)}</span><strong>{row.title}</strong><small>{result ? linked ? "AI-linked to this resolution" : "Not a resolution match" : "Asset-scored candidate · market fit not checked"}</small></span><span>{pct(result?.relevance)}</span><span>{pct(row.scores.novelty)}</span><span>{pct(row.scores.materiality)}</span></button>; })}{!stories.length && <div className="tw-empty"><strong>{feedState === "error" ? "Collected news is unavailable" : feedState === "loading" ? "Loading stored reporting…" : "No current collected evidence for this market"}</strong><p>No unrelated headlines or invented signals are substituted. Try another market or refresh the saved feed.</p></div>}</div>
        {error && <p className="tw-small-note" role="status">{error}</p>}
        <div className="tw-processing"><span>Novelty/materiality are stored asset judgments, not prediction fit.</span><span>One bounded AI batch only when requested.</span></div>
        <section className="prediction-rules"><h2>Resolution rules</h2><p>{m.description ?? "Not supplied by Polymarket. Check the contract directly."}</p><small>Resolution source: {m.resolution_source ?? "Not supplied"}</small><div className="prediction-outcomes">{m.outcomes.map(outcome => <span key={outcome.name}>{outcome.name}<strong>{pct(outcome.price)}</strong></span>)}</div>{predictionMarketHref(m) && <a className="tw-source-link" href={predictionMarketHref(m)!} target="_blank" rel="noreferrer">Open contract <ArrowUpRight size={13} /></a>}</section>
      </section>
      <aside className="tw-inspector" aria-label="Report intelligence and attention provenance">
        <div className="tw-section-title"><h2>Report intelligence</h2><span>{story ? "Stored evidence" : "No report"}</span></div>
        {story ? <><div className="tw-score-grid"><Score label={`Asset identity · ${story.ticker}`} value={pct(story.scores.identity)} /><Score label="Asset relevance" value={pct(story.scores.relevance)} /><Score label="Market resolution fit" value={pct(fit(story)?.relevance)} /><Score label="Asset attention" value={story.attention ? `${story.attention.score}/100` : "Not assessed"} /></div>
          <p className="tw-explanation">{story.attention?.what_changed ?? "Accepted collected reporting. No combined attention assessment is available for this report."}</p><p className="tw-explanation">{story.attention?.why_now}</p><p className="tw-model-note">Asset attention describes {story.ticker}, not this contract. AI-linked means model-assessed fit, not verified truth or a forecast.</p>
          <div className="tw-section-title"><h2>Source & provenance</h2></div><dl className="tw-metadata"><Meta label="Publisher" value={story.source} /><Meta label="Published" value={traderTime(story.published_at)} /><Meta label="Asset score model" value={story.model ?? "Not supplied"} /><Meta label="Asset scored" value={traderTime(story.scored_at)} /><Meta label="Attention finding" value={story.attention?.finding.replaceAll("_", " ") ?? "Not assessed"} /><Meta label="Report ID" value={story.report_id} /><Meta label="Asset score hash" value={story.request_hash ?? "Not supplied"} /></dl><a className="tw-source-link" href={story.url} target="_blank" rel="noreferrer">Read original report <ArrowUpRight size={13} /></a><a className="tw-source-link" href={workspaceAssetHref(story.beat_id)}>Open {story.ticker} workspace <ArrowUpRight size={13} /></a></> : <p className="tw-empty">Choose a market with current collected reporting to inspect its source and attention evidence.</p>}
        {judge && <><div className="tw-section-title"><h2>Prediction analysis</h2></div><dl className="tw-metadata"><Meta label="Model" value={judge.model} /><Meta label="Materiality" value={judge.results.materiality?.label ?? "Unavailable"} /><Meta label="Direction · first outcome" value={judge.results.direction?.value ?? "Unclear"} /><Meta label="Confidence" value={judge.results.confidence?.label ?? "Unavailable"} /><Meta label="Request hash" value={judge.request_hash} /></dl></>}
      </aside>
    </div>
  </article>;
}
function Stat({ label, value, note }: { label: string; value: string; note: string }) { return <div className="tw-stat"><dt>{label}</dt><dd>{value}</dd><small>{note}</small></div>; }
function Score({ label, value }: { label: string; value: string }) { return <div><span>{label}</span><strong>{value}</strong></div>; }
function Meta({ label, value }: { label: string; value: string }) { return <div><dt>{label}</dt><dd className="tw-code">{value}</dd></div>; }
