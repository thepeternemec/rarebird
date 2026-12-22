"use client";

import { useEffect, useMemo, useRef, useState, type FormEvent } from "react";
import {
  Activity, ArrowUpRight, Bitcoin, ChartNoAxesCombined, Flame, Landmark, LayoutGrid, List, Newspaper, Check, ChevronDown, Clock3, ExternalLink, RefreshCw, Search, ShieldCheck, Sparkles, Star, X,
} from "lucide-react";
import { POLYMARKET_SNAPSHOT_MS } from "@/lib/home-polymarket";
import { createPortal } from "react-dom";
import DiscoveryDesk from "./discovery-desk";
import SignalRadar from "./signal-radar";
import MarketPulse from "./market-pulse";
import FlightSky from "./flight-sky";
import MarketPicks from "./market-picks";
import { marketPicks } from "@/lib/market-picks";
import { MovementPreview } from "./movement-board";
import { movementRows, byMagnitude, significant } from "@/lib/movement";
import { marketReactions, pulseEntries } from "@/lib/market-reactions";
import { newsCoverage } from "@/lib/news-coverage";
import { POLYMARKET_SOURCE_MS } from "@/lib/closing-bands";
import "./market-pulse.css";
import ReportContext from "./report-context";
import { derivatives, isDeveloping, marketAttention, storyIndex, storyPairing, storyPriceWatch } from "@/lib/signal-desk";
import { developmentScope } from "@rarebird/contracts/attention-assessment";
import type { OpenedPrediction } from "@rarebird/api";
import { buildOpeningFeed, searchOpeningCandidates, type OpeningCandidate, type OpeningFeed } from "@/lib/prediction-openings";
import { useOpeningSnapshot } from "./use-opening-snapshot";
import { SignalCard, SignalSheet, socialSource, type Slide } from "./signal-card";
import { MarketBoard, venueSnapshot } from "./home-polymarket-feed";
import "./prediction-frontpage.css";
import "./desk-signals.css";
import "./market-attention.css";

const count = (value: number) => new Intl.NumberFormat("en-US", { notation: "compact", maximumFractionDigits: 1 }).format(value);
const time = (value: string | null | undefined) => !value || !Number.isFinite(Date.parse(value)) ? "time unavailable"
  : new Date(value).toISOString().slice(11, 16) + " UTC";
const errorText = (code: string | undefined) => code === "opening_daily_cap_reached" ? "Today's opening allowance is full. The feed stays free and resets at 00:00 UTC."
  : code === "opening_not_found" ? "That opening moved with a newer snapshot. Refresh the feed and choose again."
    : code === "opening_disabled" || code === "typesafe_not_configured" || code === "opening_gateway_not_configured" ? "AI briefs are unavailable right now. The evidence feed remains available."
      : code === "opening_gateway_credit_required" ? "The writing model is unavailable. You can still read the source and TypeSafe AI scores in the feed."
      : code === "opening_model_busy" ? "Astra is at capacity. The request may count toward today’s limit."
        : "The opening engine could not complete this read. You can still browse the feed.";
const stanceLabel: Record<"constructive" | "cautious" | "watch" | "unclear", string> = {
  constructive: "Constructive lean", cautious: "Cautious read", watch: "Worth watching", unclear: "Insufficient evidence",
};
const directionTone = (value: OpenedPrediction["jev"]["direction"]["value"]) => value === "supports" ? "support" : value === "opposes" ? "oppose" : "unclear";
const pct = (value: number | null | undefined) => value == null || !Number.isFinite(value) ? "—" : `${Math.round(value * 100)}%`;

type WatchedOpening = { id: string; title: string; subject: string; verdict: string; marketValue: string; savedAt: string };
const LAST_VISIT = "rarebird-last-signal-visit-v1";
const WATCH_KEY = "rarebird-opening-watchlist-v1";
function storedWatches(): WatchedOpening[] {
  if (typeof window === "undefined") return [];
  try {
    const raw: unknown = JSON.parse(window.localStorage.getItem(WATCH_KEY) ?? "[]");
    if (!Array.isArray(raw)) return [];
    return raw.filter((row): row is WatchedOpening => !!row && typeof row === "object"
      && ["id", "title", "subject", "verdict", "marketValue", "savedAt"].every(key => typeof (row as Record<string, unknown>)[key] === "string"))
      .slice(0, 12);
  } catch { return []; }
}

type Filter = "top" | "moves" | "linked" | "developing" | "latest" | "social" | "watching" | OpeningCandidate["kind"];
const marketLabels = { crypto: "Crypto", stock: "Stocks", polymarket: "Polymarket", hyperliquid: "Hyperliquid" } as const;

const filterIcons = { developing: Flame, moves: Activity, latest: Newspaper, linked: ChartNoAxesCombined,
  crypto: Bitcoin, stock: Landmark, watching: Star };

// A pair or price watch can expire before its story. Classify each deduplicated
// development once, using the same clock and evidence as the card.
function DevelopmentSummary({ rows, now }: { rows: OpeningCandidate[]; now: number }) {
  const pairs: string[] = [], watches: string[] = [], stocks: string[] = [], coins: string[] = [];
  for (const row of rows) {
    if (row.evidence[0]?.attention?.finding === "conflicting_evidence" || !(Date.parse(row.expiresAt ?? "") > now)) continue;
    if (storyPairing(row, now)) pairs.push(row.subject);
    else if (storyPriceWatch(row, now)) watches.push(row.subject);
    else if (row.kind === "stock") stocks.push(row.subject);
    else if (row.kind === "crypto") coins.push(row.subject);
  }
  if (!pairs.length && !watches.length && !stocks.length && !coins.length) return <p>No qualifying first-hour stories in this view.</p>;
  return <>
    {!!pairs.length && <p>Price + odds · {pairs.join(", ")} · Sampled price range below 0.5%, odds range below 2 points.</p>}
    {!!watches.length && <p>Price watch · {watches.join(", ")} · Odds unverified.</p>}
    {!!stocks.length && <p>Developing stocks · {stocks.join(", ")} · Price reaction unconfirmed.</p>}
    {!!coins.length && <p>Developing crypto · {coins.join(", ")} · Price reaction unconfirmed.</p>}
  </>;
}

type CachedRead = { until: number; promise: Promise<OpenedPrediction> };

async function requestOpening(id: string): Promise<OpenedPrediction> {
  const response = await fetch("/api/predictions/open", { method: "POST", headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ id }) });
  const body = await response.json() as { error?: string } & Partial<OpenedPrediction>;
  if (!response.ok) throw new Error(body.error);
  const brief = body.synthesis === "astra" ? body.astra : body.synthesis === "jev_only" ? body.jev_only_brief : null;
  if (!brief || !body.jev || body.candidate?.id !== id) throw new Error("opening_unavailable");
  return body as OpenedPrediction;
}

function LoadingSketch() {
  return <div className="of-skeletons" aria-hidden="true">{[0, 1, 2, 3, 4, 5].map(index => <div className="of-skeleton" key={index}><span /><span /><span /><span /></div>)}</div>;
}

export default function PredictionFrontpage() {
  const [revision, setRevision] = useState(0);
  const { sources, loading, failed, now, setNow } = useOpeningSnapshot(revision);
  const [opening, setOpening] = useState<{ id: string; status: "loading" | "ready" | "error"; result?: OpenedPrediction;
    until: number; error?: string; question?: string | null } | null>(null);
  const [question, setQuestion] = useState("");
  const [asked, setAsked] = useState(false);
  const [searchHost, setSearchHost] = useState<HTMLElement | null>(null);
  const [layout, setLayout] = useState<"grid" | "list">("grid");
  const [spotlightId, setSpotlightId] = useState<string | null>(null);
  const [inspectId, setInspectId] = useState<string | null>(null);
  const searchInput = useRef<HTMLInputElement>(null);
  useEffect(() => {
    setSearchHost(document.getElementById("desk-search"));
    try { if (localStorage.getItem("rarebird-layout") === "list") setLayout("list"); } catch { /* use grid */ }
    const onHash = () => {
      if (window.location.hash === "#watching") {
        setFilter("watching");
        setShared(null);
        document.getElementById("watching")?.scrollIntoView();
      }
    };
    onHash();
    window.addEventListener("hashchange",onHash);
    return () => window.removeEventListener("hashchange",onHash);
  }, []);
  const [filter, setFilter] = useState<Filter>("top");
  const [shared, setShared] = useState<{ id: string; report: string | null } | null>(null);
  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const id = params.get("signal");
    if (id) setShared({ id, report: params.get("report") });
  }, []);
  const [lastVisit, setLastVisit] = useState<number | null>(null);
  const [watchlist, setWatchlist] = useState<WatchedOpening[]>([]);
  const [watchLoaded, setWatchLoaded] = useState(false);
  const resultRef = useRef<HTMLElement>(null);
  const openerRef = useRef<HTMLElement | null>(null);
  const requestRef = useRef(0);
  const reads = useRef(new Map<string, CachedRead>());
  useEffect(() => { setWatchlist(storedWatches()); setWatchLoaded(true); }, []);
  useEffect(() => {
    if (!watchLoaded) return;
    try { window.localStorage.setItem(WATCH_KEY, JSON.stringify(watchlist)); } catch { /* Private browsing must not block the feed. */ }
  }, [watchlist, watchLoaded]);
  const isOpening = !!opening;
  useEffect(() => {
    if (!isOpening) return;
    const previousOverflow = document.body.style.overflow, previousFocus = openerRef.current;
    document.body.style.overflow = "hidden";
    const focusTimer = window.setTimeout(() => resultRef.current?.focus({ preventScroll: true }), 0);
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") { event.preventDefault(); close(); return; }
      if (event.key !== "Tab" || !resultRef.current) return;
      const items = [...resultRef.current.querySelectorAll<HTMLElement>(
        'a[href], button:not([disabled]), summary, [tabindex]:not([tabindex="-1"])',
      )].filter(item => item.getClientRects().length > 0);
      if (!items.length) { event.preventDefault(); resultRef.current.focus(); return; }
      const first = items[0]!, last = items[items.length - 1]!, active = document.activeElement;
      if (event.shiftKey && (active === first || active === resultRef.current)) { event.preventDefault(); last.focus(); }
      else if (!event.shiftKey && active === last) { event.preventDefault(); first.focus(); }
    };
    document.addEventListener("keydown", onKey);
    return () => {
      window.clearTimeout(focusTimer); document.removeEventListener("keydown", onKey);
      document.body.style.overflow = previousOverflow;
      if (previousFocus?.isConnected) previousFocus.focus({ preventScroll: true });
    };
  }, [isOpening]);

  const feed: OpeningFeed | null = useMemo(() => sources && now ? buildOpeningFeed(sources.attention, sources.markets, now) : null, [sources, now]);
  const board = useMemo(() => sources ? venueSnapshot(sources.markets) : null, [sources]);
  const picks = useMemo(() => marketPicks(sources?.markets, feed?.allCandidates ?? [], now), [sources,feed,now]);
  const desk = useMemo(() => derivatives(board?.hyperliquid, now), [board,now]);
  const reactions = useMemo(() => marketReactions(desk.positions,board?.hyperliquid,sources?.markets,feed?.allCandidates??[],now),
    [desk,board,sources,feed,now]);
  const allCandidates = feed?.allCandidates ?? [];
  const { stories, links } = useMemo(() => storyIndex(feed?.allCandidates ?? [], now), [feed,now]);
  const [showCoverage,setShowCoverage]=useState(false);
  const health=sources?.attention?.coverage;
  const matching = health?.matching_status ?? health?.worker_status;
  const pending = health?.pending_mappings ?? 0;
  const held = Math.min(health?.reserved_unscored ?? 0, pending);
  const waiting = pending - held;
  const displayed = sources?.attention?.news_discoveries?.length ?? 0;
  const { label: newsLabel, counts } = newsCoverage(sources?.attention, now);

  const [showCharts, setShowCharts] = useState(false);
  useEffect(() => {
    if (new URLSearchParams(location.search).has("perp") || location.hash === "#perps") setShowCharts(true);
  }, []);
  const [chartTarget, setChartTarget] = useState<{ticker: string} | null>(null);
  const [extraCount, setExtraCount] = useState(0);
  const { ranked, developing: developments, measured, news } = marketAttention(allCandidates, stories);
  const latest = [...news]
    .sort((a, b) => Date.parse(b.evidence[0]!.published_at) - Date.parse(a.evidence[0]!.published_at));
  const social = latest.filter(row => socialSource(row.evidence[0]));
  const latestPublication = latest[0]?.evidence[0]?.published_at;
  const saved = new Set(watchlist.map(w => w.id));
  const watching = allCandidates.filter(c => saved.has(c.id));
  const sharedCard = shared && allCandidates.find(c => c.id === shared.id && (c.evidence[0]?.report_id ?? null) === shared.report);
  const filters: { key: Filter; label: string; rows: OpeningCandidate[] }[] = [
    { key: "top", label: "Top signals", rows: ranked },
    { key: "developing", label: `Developing · ${developments.length}`, rows: developments },
    { key: "moves", label: "Market moves", rows: measured },
    { key: "latest", label: "Latest reports", rows: latest },
    { key: "social", label: `Social · ${social.length}`, rows: social },
    { key: "linked", label: "With markets", rows: news.filter(c=>links.has(c.id)) },
    ...Object.entries(marketLabels).map(([key, label]) => ({ key: key as OpeningCandidate["kind"], label,
      rows: allCandidates.filter(c => c.kind === key) })),
    { key: "watching", label: `Watching · ${watching.length}`, rows: watching },
  ];
  const active = filters.find(f => f.key === filter && (f.rows.length || filter === "watching")) ?? filters[0]!;
  const candidates = sharedCard ? [sharedCard, ...active.rows.filter(c => c.id !== sharedCard.id).slice(0, 5)] : active.rows;
  const movers = useMemo(() => {
    const groups = movementRows({now, feed:sources?.attention});
    const short = Array.from(groups.recent.values()).filter(significant);
    const hourly = Array.from(groups.hour.values()).filter(significant);
    if (!short.length && !hourly.length) return [];
    return (short.length ? short : hourly).sort(byMagnitude).slice(0,5);
  },[sources,now]);
  const featured = !shared && active.key === "top" && ranked.length > 0;
  const visible = candidates.slice(0, (featured ? 7 : 6) + extraCount);
  const spotlight = featured ? visible.slice(0, 5) : [];
  const index = Math.max(0, spotlight.findIndex(c => c.id === spotlightId));
  const lead = spotlight[index];
  // Prefer a question with the exact same report as the spotlight, when available.
  const paired = lead?.evidence[0]?.report_id;
  const linkedPick = paired ? picks.find(pick => (!picks[0]?.pair || pick.pair) && pick.report?.report_id === paired) : undefined;
  const orderedPicks = linkedPick ? [linkedPick, ...picks.filter(pick => pick !== linkedPick)] : picks;
  const tiles = visible.filter(c => c !== lead);
  const inspected = allCandidates.find(c => c.id === inspectId);
  useEffect(() => {
    if (!loading && inspectId && !inspected) setInspectId(null);
  }, [inspectId, inspected, loading]);
  const slide: Slide = { index, count: spotlight.length, change: n => {
    const next = spotlight[(n + spotlight.length) % spotlight.length];
    if (next) setSpotlightId(next.id);
  }};
  // The reactions desk should add market context, never repeat a visible news card.
  const pulse = pulseEntries(reactions, stories.filter(row => !visible.includes(row)), now);
  const venueView = active.key === "hyperliquid" || active.key === "polymarket";
  const feedLabel = loading ? "Reading all four markets…" : failed ? "Live sources unavailable"
    : !candidates.length ? "No current findings"
    : developments.length ? `${count(developments.length)} developing ${developments.length === 1 ? "story" : "stories"} in the last hour`
    : latestPublication ? `Latest lead · ${time(latestPublication)}`
    : feed?.attentionAvailable ? "No recent reports" : "Reporting unavailable";
  function choose(key: Filter) {
    if (shared || window.location.hash === "#watching") {
      const url = new URL(window.location.href);
      if (url.hash === "#watching") url.hash = "";
      url.searchParams.delete("signal");
      url.searchParams.delete("report");
      window.history.replaceState(window.history.state, "", url);
      setShared(null);
    }
    setSpotlightId(null);
    setExtraCount(0);
    setFilter(key);
  }

  // Save just the last successful attention snapshot clock. First visits and failed loads have no 'new' claim.
  useEffect(() => {
    const at = Date.parse(sources?.attention?.generated_at ?? "");
    if (!feed?.attentionAvailable || !Number.isFinite(at)) return;
    try {
      const previous = Number(window.localStorage.getItem(LAST_VISIT));
      if (previous > 0 && previous <= at) setLastVisit(previous);
      if (!Number.isFinite(previous) || previous < at) window.localStorage.setItem(LAST_VISIT, String(at));
    } catch { /* Private browsing keeps the same feed without visit markers. */ }
  }, [sources, feed?.attentionAvailable]);
  const matches = useMemo(() => searchOpeningCandidates(allCandidates, question, 5), [allCandidates, question]);
  const refresh = () => {
    requestRef.current += 1;
    reads.current.clear();
    setOpening(null);
    setInspectId(null);
    setSpotlightId(null);
    setRevision(value => value + 1);
  };

  // One wake-up at the next expiry. No feed requests or model retries on a timer.
  const deskDeadlines = [
    ...picks.map(pick => pick.pair?.deadline ?? Infinity),
    Date.parse(sources?.attention?.valid_until ?? ""),
    ...(sources?.attention?.movements ?? []).map(m => Date.parse(m.expires_at)),
    Date.parse(board?.hyperliquid?.valid_until ?? ""),
    ...(board?.hyperliquid?.contracts ?? []).flatMap(contract => [Date.parse(contract.expiry), Date.parse(contract.valid_until)]),
    ...(board?.hyperliquid?.perps ?? []).map(perp => Date.parse(perp?.observed_at) + 12 * 60_000),
    ...(board?.hyperliquid?.contracts ?? []).flatMap(c => [c.observed_at, c.book_observed_at].map(at => Date.parse(at ?? "") + 12*60_000)),
    ...(board ? [board.loadedAt + POLYMARKET_SNAPSHOT_MS] : []),
    ...(board?.markets ?? []).flatMap(market => [Date.parse(market.end_date ?? ""),
      // Only a supported closing market can affect the desk when its source ages out.
      /^Will the price of (Bitcoin|Ethereum|Solana) be above /.test(market.question)
        ? Date.parse((market as {updated_at?: string}).updated_at ?? "")+POLYMARKET_SOURCE_MS : NaN]),
  ].filter(deadline => deadline > now);
  const nextExpiry = Math.min(...deskDeadlines, Date.parse(feed?.validUntil ?? "") || Infinity,
    opening?.until ?? Infinity);
  useEffect(() => {
    if (!now || !Number.isFinite(nextExpiry)) return;
    function expire() {
      const current = Date.now();
      if (current < nextExpiry) return;
      for (const [id, read] of reads.current) {
        if (read.until <= current) reads.current.delete(id);
      }
      if (opening && opening.until <= current) close();
      setNow(current);
    }
    const timer = window.setTimeout(expire, Math.max(0, nextExpiry - Date.now()));
    document.addEventListener("visibilitychange", expire);
    return () => { window.clearTimeout(timer); document.removeEventListener("visibilitychange", expire); };
  }, [nextExpiry, opening, now, setNow]);

  async function open(candidate: OpeningCandidate, askedQuestion: string | null = null) {
    if (loading) return;
    const until = Date.parse(candidate.expiresAt ?? "");
    const current = Date.now();
    if (!(until > current)) { setNow(current); close(); return; }
    if (!opening) openerRef.current = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    const request = ++requestRef.current;
    setOpening({ id: candidate.id, status: "loading", until, question: askedQuestion });
    // Sharing a pending promise also covers closing the dialog before a model finishes.
    const cache = reads.current;
    let read = cache.get(candidate.id);
    if (!read || read.until <= current) {
      read = { until, promise: requestOpening(candidate.id) };
      cache.set(candidate.id, read);
    }
    try {
      const result = await read.promise;
      read.until = Math.min(until, Date.parse(result.candidate.expiresAt ?? ""));
      if (!(read.until > Date.now())) throw new Error("opening_not_found");
      if (requestRef.current === request) setOpening({ id: candidate.id, status: "ready", result, until: read.until, question: askedQuestion });
    } catch (error) {
      if (cache.get(candidate.id) === read) cache.delete(candidate.id);
      if (requestRef.current === request) setOpening({ id: candidate.id, status: "error", until,
        error: errorText(error instanceof Error ? error.message : undefined), question: askedQuestion });
    }
  }
  function close() { requestRef.current += 1; setOpening(null); }
  function previewSearch(row: OpeningCandidate) {
    setAsked(false);
    searchInput.current?.blur();
    setInspectId(row.id);
  }
  function ask(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const text = question.trim().slice(0, 240);
    if (!text) return;
    if (matches.length === 1 && !developmentScope(text)) {
      previewSearch(matches[0]!);
    } else setAsked(true);
  }
  const watched = !!opening && watchlist.some(row => row.id === opening.id);
  function toggleWatch(selected: OpeningCandidate) {
    setWatchlist(rows => rows.some(row => row.id === selected.id) ? rows.filter(row => row.id !== selected.id)
      : [...rows, { id: selected.id, title: selected.title, subject: selected.subject, verdict: selected.guidance.verdict,
        marketValue: selected.marketValue, savedAt: new Date().toISOString() }].slice(-12));
  }

  const selected = opening ? allCandidates.find(row => row.id === opening.id) ?? null : null;
  const result = opening?.status === "ready" ? opening.result : undefined;
  const insufficient = result?.astra_unavailable_reason === "insufficient_evidence";
  const reading = result?.astra ?? result?.jev_only_brief ?? null;
  const feedState = loading ? "loading" : failed ? "error" : candidates.length ? "ready" : "empty";
  const sourceNote = feed && (feed.attentionAvailable || feed.hyperliquidAvailable) && !feed.marketsAvailable
    ? "Prediction-market quotes are temporarily unavailable; received market evidence remains below."
    : feed && feed.attentionAvailable && !feed.hyperliquidAvailable ? "Hyperliquid is unavailable in this snapshot."
    : feed && !feed.attentionAvailable && allCandidates.length ? "Stock and crypto reporting is unavailable in this snapshot." : null;

  function actions(row: OpeningCandidate) {
    return {
      row, now, saved: saved.has(row.id), busy: loading || (opening?.id === row.id && opening.status === "loading"),
      onSave: () => toggleWatch(row),
      onBrief: () => {
        setInspectId(null);
        void open(row);
      },
    };
  }
  function card(row: OpeningCandidate, carousel?: Slide) {
    const fresh = !!lastVisit && !!row.development && isDeveloping(row) && Date.parse(row.development.published_at) > lastVisit;
    return <SignalCard {...actions(row)} slide={carousel} fresh={fresh} onInspect={() => setInspectId(row.id)}/>;
  }
  const quickPicks = [...new Set(ranked.map(row=>row.subject))].slice(0,4);
  const search = <form className="desk-ask" role="search" onSubmit={ask}
      onKeyDown={event=>{ if(event.key==="Escape") { setAsked(false); searchInput.current?.blur(); } }}
      onBlur={event=>{if(!event.currentTarget.contains(event.relatedTarget as Node | null)) setAsked(false);}}>
    <label htmlFor="of-question" className="desk-hidden">Ask your own question</label>
    <div className="desk-search-field">
      <Search size={19} aria-hidden="true" />
      <input id="of-question" ref={searchInput} type="text" value={question} maxLength={240} autoComplete="off"
        placeholder="Search signals" aria-describedby="of-ask-hint"
        onFocus={()=>setAsked(true)}
        onChange={event => { setQuestion(event.target.value); setAsked(true); }} />
      {question.trim() ? <button type="submit" disabled={loading} aria-label="Find & open">Find</button> : <kbd>/</kbd>}
      <button type="button" className="search-close" aria-label="Close search" onClick={event=>{setAsked(false);setQuestion("");event.currentTarget.blur();}}><X size={16}/></button>
    </div>
    <p id="of-ask-hint" className="desk-hidden">Search a ticker or paste a market link to preview signals.</p>
    {asked && !question.trim() && !!quickPicks.length && <div className="desk-suggestions search-tickers">
      <small>In the feed</small>
      {quickPicks.map(symbol=><button type="button" key={symbol} onClick={()=>{searchInput.current?.focus();setQuestion(symbol);}}>{symbol}</button>)}
    </div>}
    {asked && question.trim() && <div className="desk-suggestions" aria-live="polite">
      {!matches.length && !loading && <small>No signals match this search.</small>}
      <div className="of-ask-matches">
        {matches.map(match=><button type="button" className="signal-result" key={match.id} onClick={()=>previewSearch(match)}>
          <div><small>{match.categoryLabel} · {match.subject}</small><strong>{match.title}</strong></div>
          <span>{match.marketValue}</span>
        </button>)}
      </div>
      <a href={"/app/markets?q="+encodeURIComponent(question.trim().slice(0,80))}>Search all prediction markets <ArrowUpRight size={14}/></a>
      <small>Preview any signal for free. AI briefs use the daily allowance.</small>
    </div>}
  </form>;
  const refreshControl = <button className="desk-refresh" type="button" aria-label="Refresh prediction feed" disabled={loading} onClick={refresh}><RefreshCw size={16}/></button>;
  const tools=board && <SignalRadar onChart={ticker => { setShowCharts(true); setChartTarget({ticker}); }} body={sources?.markets} desk={desk} now={now}/>;
  return <>
    {searchHost ? createPortal(search,searchHost) : <div className="desk-hidden">{search}</div>}
    <section className="of-front of-front-app" id="openings" aria-labelledby="openings-title" data-state={feedState} aria-busy={loading}>
    <div className="of-shell">
    {!shared && active.key === "top" && <>
      {(lead || picks.length > 0 || movers.length > 0) && <div className="signal-spotlights">
        <FlightSky variant="app" />
        {lead && card(lead,slide)}
        <MarketPicks key={linkedPick?.market.id ?? "browse"} compact={!!lead} picks={orderedPicks} loading={loading} />
        {!picks.length && !!movers.length && <MovementPreview rows={movers}/>}
      </div>}
      {!!picks.length && !!movers.length && <MovementPreview rows={movers}/>}
    </>}
    {loading && !feed && <div className="signal-placeholder" aria-hidden="true"/>}
    <div id="watching" className="desk-signals-head">
      <h1 id="openings-title">Market attention</h1>
      <div className="desk-feed-status" role="status">
        {health && <button className="desk-health-toggle" type="button" aria-expanded={showCoverage} aria-controls="news-health"
          aria-label="News coverage details" onClick={()=>setShowCoverage(v=>!v)}>
          <i data-stale={!feed?.attentionAvailable || undefined}/>
          {!loading && feed?.attentionAvailable && <span className="desk-updated">Updated</span>}
          <span>{loading ? "Updating" : feed?.attentionAvailable ? time(health.worker_last_success_at ?? sources?.attention?.generated_at) : "Coverage"}</span><ChevronDown size={14} aria-hidden="true"/>
        </button>}
        {refreshControl}
      </div>
    </div>
    <p className="attention-description">News discoveries and market moves, together. <span>Selected with <strong>TypeSafe AI</strong>.</span></p>
    {health && <div id="news-health" hidden={!showCoverage}>
      <strong>Last news check · {time(health.worker_last_success_at)}</strong>
      <p>{feedLabel} · {newsLabel}</p>
      <p>{counts ? `${counts.passed} of ${counts.total} news requests succeeded.` : "Request counts unavailable."}
        {" "}Rarebird checks feeds every 10 minutes. A successful check can return no new articles.</p>
      {matching==="ready" && health.pending_mappings===0 && <p>TypeSafe AI checked all selected headline matches in this view.</p>}
      {matching==="disabled" && <p>AI scoring is paused.</p>}
      {matching==="unavailable" && <p>AI scoring is unavailable.</p>}
      {matching==="stale" && <p>These results are from an older scan.</p>}
      {waiting > 0 && <p>{waiting} headline and asset {waiting === 1 ? "match awaits" : "matches await"} scoring. Fresh developments get priority.</p>}
      {held > 0 && <p>{held} {held === 1 ? "match has" : "matches have"} no confirmed score after an earlier attempt. Rarebird skips automatic retries to avoid duplicate charges.</p>}
      {matching==="partial" && !pending && <p>Some scoring is incomplete.</p>}
      {health.eligible_discoveries != null && displayed < health.eligible_discoveries
        ? <p>Showing {displayed} of {health.eligible_discoveries} qualifying discoveries. First-hour developments come first.</p>
        : health.truncated && <p>This snapshot reached its result limit. Only a selection of reports and signals is shown.</p>}
      {showCoverage && feed?.attentionAvailable && <DevelopmentSummary rows={developments} now={now}/>}
      {health.notes?.filter(note => !note.startsWith("Early signals ·") &&
        !(health.eligible_discoveries != null && note.includes("assets with qualifying reports"))).map((note,i)=><p key={i}>{note}</p>)}
    </div>}
    {!!allCandidates.length && <div className="signal-tools">
      <div className="of-filters" role="group" aria-label="Filter signals">
        {filters.filter(f => f.key === "top" || f.rows.length || f.key === "watching" && filter === "watching").map(f => {
          const Icon = filterIcons[f.key as keyof typeof filterIcons];
          return <button key={f.key} data-filter={f.key} type="button" aria-pressed={active.key === f.key}
            onClick={event => {
              choose(f.key);
              event.currentTarget.scrollIntoView({block:"nearest", inline:"nearest"});
            }}>{Icon && <Icon size={16} aria-hidden="true"/>}{f.label}</button>;
        })}
      </div>
      <div role="group" aria-label="Feed layout" className="signal-layout">
        {(["grid","list"] as const).map(mode=><button type="button" key={mode} aria-pressed={mode===layout} aria-label={mode === "grid" ? "Grid view" : "List view"}
          onClick={()=>{setLayout(mode);try {localStorage.setItem("rarebird-layout",mode);} catch { /* session only */ }}}>
          {mode === "grid" ? <LayoutGrid size={17}/> : <List size={18}/>}
        </button>)}
      </div>
    </div>}
    {shared && !loading && !failed && <div className="of-shared" role="status">
      <span>{sharedCard ? "Shared signal · showing the latest snapshot" : "That signal is no longer in this snapshot. Check the current feed below."}</span>
      <button type="button" onClick={() => choose("top")}>View top signals</button>
    </div>}

    {filter === "watching" && watchlist.length > 0 && <div className="of-watching" aria-label="Watched openings">
      <span className="of-watching-label"><Star size={12} aria-hidden="true" /> Watching · {watchlist.length} saved</span>
      <div className="of-watching-list">{watchlist.map(item => {
        const current = allCandidates.find(candidate => candidate.id === item.id);
        if (!current) return <span className="of-watch-gone" key={item.id}>{item.subject} · not in this snapshot</span>;
        const revised = item.title !== current.title;
        const changed = revised || current.guidance.verdict !== item.verdict || current.marketValue !== item.marketValue;
        return <button type="button" key={item.id} data-changed={changed || undefined} aria-label={`Open watched prediction ${item.subject}: ${current.title}`}
          onClick={() => {setExtraCount(12);setInspectId(current.id);}}>
          <strong>{item.subject}</strong><span>{revised ? "Updated report" : item.verdict !== current.guidance.verdict ? `${item.verdict} → ${current.guidance.verdict}` : current.guidance.verdict}</span>
          <small>{item.marketValue !== current.marketValue ? `${item.marketValue} → ${current.marketValue}` : current.marketValue}</small>
        </button>;
      })}</div>
      <button className="of-watching-clear" type="button" onClick={() => setWatchlist([])}>Clear</button>
    </div>}

      {inspected && <SignalSheet {...actions(inspected)} dismiss={()=>setInspectId(null)}>
        <ReportContext pulse={reactions.find(r=>r.asset?.id===inspected.id && r.news?.item.report_id===inspected.evidence[0]?.report_id)}
          positions={desk.positions} row={inspected} now={now} feed={sources?.attention} related={links.get(inspected.id)}/>
      </SignalSheet>}
      {opening && <div className="of-opening-layer" onMouseDown={event => { if (event.target === event.currentTarget) close(); }}>
      <section ref={resultRef} tabIndex={-1} role="dialog" aria-modal="true" aria-labelledby="opening-title" className="of-opening" aria-live="polite">
        <header className="of-opening-head">
          <div><span className="of-opening-kicker"><Sparkles size={13} aria-hidden="true" />{result
            ? result.synthesis === "astra" ? "Opened prediction · Jev → GPT-6.3 Astra" : "Opened prediction · Jev-only read"
            : "Opening in progress"}</span>
            <h3 id="opening-title">{result?.candidate.title ?? selected?.title ?? "Your opening"}</h3>
            {result && reading && <p>{result.candidate.subject} · {result.candidate.marketValue} · {stanceLabel[reading.stance]}</p>}
            {opening.question && <p className="of-asked"><span>You asked</span>{opening.question}</p>}</div>
          <div className="of-opening-head-actions">
            {result && selected && <button type="button" className="of-watch-toggle" aria-pressed={watched} onClick={() => toggleWatch(selected)}>
              <Star size={13} aria-hidden="true" fill={watched ? "currentColor" : "none"} />{watched ? "Watching" : "Watch this"}
            </button>}
            <button type="button" className="of-icon-button" aria-label="Close opened prediction" onClick={close}><X size={18} aria-hidden="true" /></button>
          </div>
        </header>
        {opening.status === "loading" && <div className="of-opening-wait" role="status"><span className="of-thinking-dot" /><div><strong>Preparing your AI brief…</strong><p>Jev is checking the evidence. Astra can write a brief when the evidence is strong enough.</p></div></div>}
        {opening.status === "error" && <div className="of-opening-error" role="alert"><strong>Brief unavailable.</strong><p>{opening.error}</p><button type="button" className="of-empty-action" onClick={() => selected && open(selected, opening.question ?? null)}>Try this opening again</button></div>}
        {result && reading && <>
          <div className="of-opening-lead" data-stance={reading.stance}>
            <p className="of-stance">{stanceLabel[reading.stance]} <span>· {result.synthesis === "astra" ? `${result.models.jev} → ${result.models.astra}` : `${result.models.jev} · Jev-only opening`}</span></p>
            <h4>{reading.headline}</h4>
            <p className="of-thesis">{reading.thesis}</p>
          </div>
          {result.synthesis === "jev_only" && <div className="of-fallback-note" role="status">
            {insufficient ? "Astra skipped this brief because the evidence did not support a direction."
              : "GPT-6.3 Astra is unavailable. This brief uses Jev’s assessment alone."}
          </div>}
          <div className="of-opening-grid">
            <article><h5><span>Market</span><small>{result.candidate.marketCaption}</small></h5><strong className="of-opening-value">{result.candidate.marketValue}</strong>{result.candidate.change && <span className="of-opening-change">{result.candidate.change} recently</span>}<p>{reading.market_read}</p></article>
            <article><h5><span>TypeSafe AI assessment</span><small>{result.models.jev} · TypeSafe AI</small></h5><div className={`of-jev-verdict ${directionTone(insufficient ? "unclear" : result.jev.direction.value)}`}><span>{insufficient ? "Direction withheld" : result.jev.direction.label}</span><strong>{insufficient ? "Insufficient evidence" : result.jev.strength.label}</strong></div><p>{reading.jev_read}</p><small className="of-jev-note">This assessment describes the evidence.</small></article>
            <article><h5><span>What would change it</span></h5><p>{reading.wrong_if}</p></article>
            <article className="of-watch"><h5><span>Watch next</span><small>{result.synthesis === "astra" ? `${reading.confidence} writer confidence · not calibrated` : "deterministic Jev-only read"}</small></h5><ol>{reading.watch.map(item => <li key={item}><Check size={13} aria-hidden="true" />{item}</li>)}</ol></article>
          </div>
          <footer className="of-opening-foot">
            <div className="of-model-pills"><span><i className="of-model-dot" /> Jev · {result.models.jev}</span>{result.synthesis === "astra"
              ? <span><i className="of-model-dot" /> GPT-6.3 Astra · via Vercel AI Gateway</span>
              : <span className="of-model-unavailable">GPT-6.3 Astra · no brief generated</span>}<span><Clock3 size={12} aria-hidden="true" /> {time(result.generated_at)}</span><span><ShieldCheck size={12} aria-hidden="true" /> Opening {result.quota.used} / {result.quota.limit} today</span></div>
            <details className="of-receipts"><summary>Sources and model details</summary>
              <div className="of-receipt-grid">
                <div><small>Jev evidence direction</small><strong>{result.jev.direction.label} · {pct(result.jev.direction.probabilities[result.jev.direction.value])}</strong><span>Supports {pct(result.jev.direction.probabilities.supports)} · Opposes {pct(result.jev.direction.probabilities.opposes)} · Unclear {pct(result.jev.direction.probabilities.unclear)}</span></div>
                <div><small>Jev strength &amp; fit</small><strong>{result.jev.strength.label} · fit {pct(result.jev.candidateFit)}</strong><span>Possible surprise in the snapshot {pct(result.jev.possibleSurprise)}. These are evidence judgments, not event probabilities.</span></div>
                <div><small>Tokens &amp; receipts</small><code>Jev {result.usage.jev_input_tokens} in / {result.usage.jev_output_tokens} out · Astra {result.usage.astra_input_tokens ?? "not called"} in / {result.usage.astra_output_tokens ?? "not called"} out</code><span>Jev hash {result.receipts.jev_request_hash.slice(0, 20)}… · Astra {result.receipts.astra_response_id ?? "no response ID"}</span></div>
              </div>
              <p className="of-origin">Opened from a {time(result.candidate.observedAt)} observation. This is research analysis built from the named snapshot and typed judgments; it is not a personalized recommendation, a guarantee, a calibrated outcome probability or an instruction to trade.</p>
              <ul className="of-source-list">{result.evidence.map(row => <li key={row.report_id}><a href={row.url} target="_blank" rel="noopener noreferrer">{row.title} <ExternalLink size={11} aria-hidden="true" /></a><span>{row.source} · {time(row.published_at)}</span></li>)}</ul>
            </details>
            <p className="of-disclaimer">Research guidance only · not investment advice · no trading or execution. Market prices are crowd quotes, not Rarebird forecasts.</p>
          </footer>
        </>}
      </section>
      </div>}
    {sourceNote && !loading && <p className="of-source-note">{sourceNote}</p>}
    {loading && !feed ? <LoadingSketch /> : failed ? <div className="of-empty" role="status">
      <strong>The signal feed is temporarily unavailable.</strong>
      <p>We could not read the live sources. No substitute prices or findings are shown. Refresh to try again.</p>
      <button type="button" className="of-empty-action" onClick={refresh}>Refresh the feed</button>
    </div> : filter === "watching" && !watching.length ? <div className="of-empty" role="status">
      <strong>{watchlist.length ? "Your saved signals have expired." : "Your watchlist is empty."}</strong>
      <p>Star a signal to follow its price and reporting in this browser.</p>
      <button className="of-empty-action" type="button" onClick={()=>choose("top")}>Explore signals</button>
    </div> : !candidates.length ? <div className="of-empty" role="status">
      <strong>No current attention findings</strong>
      <p>{feed?.attentionAvailable ? "No stock or crypto signal passed the current evidence checks." : "Waiting for a fresh news and price assessment."} {board && "You can still explore venue data below."}</p>
      <button type="button" className="of-empty-action" onClick={refresh}>Refresh the feed</button>
    </div> : <>
      {venueView && <p className="attention-venue-note">These are venue quotes. TypeSafe AI scores the supporting reports where available.</p>}
      {!!tiles.length && <ol className="signal-deck" data-layout={layout} aria-label={venueView ? "Venue quotes" : "Current attention findings"}>
        {tiles.map(candidate => <li key={candidate.id}>{card(candidate)}</li>)}
      </ol>}
      {candidates.length > visible.length && <button className="rd-more" type="button" onClick={()=>setExtraCount(n=>n+6)}>Show more · {candidates.length-visible.length} remaining</button>}
      <p className="of-footnote">Market prices may already reflect the news. AI briefs use a shared daily allowance.</p>
    </>}
    </div>
  </section>
  {!shared && filter !== "watching" && (pulse.length ? <div className="attention-markets">
    <div className="reaction-header"><h2>Market reactions</h2><a href="#signals">Compare venues <ArrowUpRight size={16}/></a></div>
    <MarketPulse rows={pulse} saved={saved} watch={toggleWatch} coverage={newsLabel}/>
    {board && <details className="mp-tools">
      <summary>Market tools <span>Strikes, ranges &amp; positioning</span><ChevronDown size={16}/></summary>
      {tools}
    </details>}
  </div> : tools)}
  {!shared && filter !== "watching" && (!!desk.positions.length || showCharts) &&
    <details className="mp-tools" id="perps" tabIndex={-1} open={showCharts}
      onToggle={event => setShowCharts(event.currentTarget.open)}>
      <summary>Perp charts <span>Hyperliquid · Price and open interest</span><ChevronDown size={16}/></summary>
      {showCharts && <DiscoveryDesk target={chartTarget} board={board} now={now} loading={loading}/>}
    </details>}
  <MarketBoard workspace snapshot={board} loading={loading} onRefresh={refresh} />
  </>;
}
