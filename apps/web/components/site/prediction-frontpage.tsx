"use client";

import { useEffect, useMemo, useRef, useState, type FormEvent } from "react";
import {
  ArrowRight, ArrowUpRight, BrainCircuit, Check, Clock3, ExternalLink, Gauge, RefreshCw, Search, ShieldCheck, Sparkles, Star, X,
} from "lucide-react";
import { developmentScope, AttentionAssessmentFeedResponseSchema, type AttentionAssessmentFeedResponse } from "@rarebird/contracts/attention-assessment";
import type { OpenedPrediction } from "@rarebird/api";
import { OPENING_PRICE, MICRO_PER_DOLLAR } from "@/lib/pricing";
import { buildOpeningFeed, searchOpeningCandidates, type OpeningCandidate, type OpeningFeed } from "@/lib/prediction-openings";
import { publicSnapshotUrl } from "@/lib/public-snapshot-url";
import ShareDiscovery from "./share-discovery";
import CryptoMark from "./crypto-mark";
import { MarketBoard, venueSnapshot } from "./home-polymarket-feed";
import "./prediction-frontpage.css";

const count = (value: number) => new Intl.NumberFormat("en-US", { notation: "compact", maximumFractionDigits: 1 }).format(value);
const time = (value: string | null | undefined) => !value || !Number.isFinite(Date.parse(value)) ? "time unavailable"
  : new Date(value).toISOString().slice(11, 16) + " UTC";
const usd = `$${(OPENING_PRICE / MICRO_PER_DOLLAR).toFixed(2)}`;
const errorText = (code: string | undefined) => code === "opening_daily_cap_reached" ? "Today's opening allowance is full. The feed stays free and resets at 00:00 UTC."
  : code === "opening_not_found" ? "That opening moved with a newer snapshot. Refresh the feed and choose again."
    : code === "opening_disabled" || code === "typesafe_not_configured" || code === "opening_gateway_not_configured" ? "The opening engine is not enabled for this deployment yet. The evidence feed remains available."
      : code === "opening_gateway_credit_required" ? "The GPT-6.3 Astra step needs Vercel AI Gateway credit on this deployment. The feed and Jev evidence remain available; add credit and try again."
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

type Filter = "top" | "developing" | "latest" | "watching" | OpeningCandidate["kind"];
const marketLabels = { crypto: "Crypto", stock: "Stocks", polymarket: "Polymarket", hyperliquid: "Hyperliquid" } as const;

function SignalMark({ candidate }: { candidate: OpeningCandidate }) {
  // A quoted contract is measured in cents. No evidence score is displayed as odds.
  if (candidate.kind === "polymarket" || candidate.kind === "hyperliquid") {
    const cents = Number(candidate.marketValue.replace("¢", ""));
    if (Number.isFinite(cents) && cents >= 0 && cents <= 100) return <svg className="of-quote-ring" viewBox="0 0 42 42" aria-hidden="true">
      <circle cx="21" cy="21" r="17" pathLength="100" />
      <circle cx="21" cy="21" r="17" pathLength="100" transform="rotate(-90 21 21)" strokeDasharray={`${cents} 100`} />
      <text x="21" y="24.5" textAnchor="middle">{cents < 1 ? "<1" : cents > 99 && cents < 100 ? ">99" : Math.round(cents)}¢</text>
    </svg>;
  }
  return candidate.kind === "crypto" && ["BTC", "ETH", "SOL", "HYPE"].includes(candidate.subject)
    ? <CryptoMark ticker={candidate.subject} />
    : <span className="of-initial" aria-hidden="true">{candidate.subject.slice(0, 1)}</span>;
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

export default function PredictionFrontpage({ variant = "home" }: { variant?: "home" | "app" }) {
  const [revision, setRevision] = useState(0);
  const [sources, setSources] = useState<{ attention: AttentionAssessmentFeedResponse | null; markets: Parameters<typeof venueSnapshot>[0] } | null>(null);
  const [loading, setLoading] = useState(true), [failed, setFailed] = useState(false), [now, setNow] = useState(0);
  const [opening, setOpening] = useState<{ id: string; status: "loading" | "ready" | "error"; result?: OpenedPrediction;
    until: number; error?: string; question?: string | null } | null>(null);
  const [question, setQuestion] = useState("");
  const [asked, setAsked] = useState(false);
  const [filter, setFilter] = useState<Filter>("top");
  const [shared, setShared] = useState<{ id: string; report: string | null } | null>(null);
  useEffect(() => {
    if (variant !== "app") return;
    const params = new URLSearchParams(window.location.search);
    const id = params.get("signal");
    if (id) setShared({ id, report: params.get("report") });
  }, [variant]);
  const [lastVisit, setLastVisit] = useState<number | null>(null);
  const [watchlist, setWatchlist] = useState<WatchedOpening[]>([]);
  const [watchLoaded, setWatchLoaded] = useState(false);
  const resultRef = useRef<HTMLElement>(null);
  const openerRef = useRef<HTMLElement | null>(null);
  const requestRef = useRef(0);
  const reads = useRef(new Map<string, CachedRead>());
  const Heading = variant === "app" ? "h1" : "h2";

  useEffect(() => {
    const controller = new AbortController();
    let alive = true;
    requestRef.current += 1;
    reads.current.clear();
    setLoading(true); setFailed(false); setOpening(null);
    const get = (url: string) => fetch(url, { signal: controller.signal, credentials: "omit", headers: { Accept: "application/json" } });
    void Promise.allSettled([
      get("/api/markets?include=hyperliquid").then(async response => { if (!response.ok) throw new Error("markets"); return response.json(); }),
      get(publicSnapshotUrl("/api", "/v2/attention?limit=50")).then(async response => { if (!response.ok) throw new Error("attention"); return response.json(); }),
    ]).then(([marketResult, attentionResult]) => {
      if (!alive) return;
      let attention: AttentionAssessmentFeedResponse | null = null;
      if (attentionResult.status === "fulfilled") {
        const parsed = AttentionAssessmentFeedResponseSchema.safeParse(attentionResult.value);
        if (parsed.success) attention = parsed.data;
      }
      const markets = marketResult.status === "fulfilled" ? marketResult.value : null;
      setSources({ attention, markets }); setNow(Date.now()); setLoading(false);
      setFailed(!attention && !markets);
    }).catch(() => { if (alive) { setLoading(false); setFailed(true); } });
    return () => { alive = false; controller.abort(); };
  }, [revision]);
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
  const board = useMemo(() => variant === "app" && sources ? venueSnapshot(sources.markets) : null, [sources, variant]);
  const allCandidates = feed?.allCandidates ?? [];
  const developments = allCandidates.filter(c => c.development && c.development.phase !== "moving");
  const latest = allCandidates.filter(c => (c.kind === "stock" || c.kind === "crypto") && c.evidence[0])
    .sort((a, b) => Date.parse(b.evidence[0]!.published_at) - Date.parse(a.evidence[0]!.published_at));
  const latestPublication = latest[0]?.evidence[0]?.published_at;
  const saved = new Set(watchlist.map(w => w.id));
  const watching = allCandidates.filter(c => saved.has(c.id));
  const sharedCard = shared && allCandidates.find(c => c.id === shared.id && (c.evidence[0]?.report_id ?? null) === shared.report);
  const filters: { key: Filter; label: string; rows: OpeningCandidate[] }[] = [
    { key: "top", label: "Top signals", rows: feed?.candidates ?? [] },
    { key: "developing", label: `Developing · ${developments.length}`, rows: developments },
    { key: "latest", label: "Latest reports", rows: latest },
    ...Object.entries(marketLabels).map(([key, label]) => ({ key: key as OpeningCandidate["kind"], label,
      rows: allCandidates.filter(c => c.kind === key) })),
    { key: "watching", label: `Watching · ${watching.length}`, rows: watching },
  ];
  const active = filters.find(f => f.key === filter && f.rows.length) ?? filters[0]!;
  const candidates = sharedCard ? [sharedCard, ...active.rows.filter(c => c.id !== sharedCard.id).slice(0, 5)] : active.rows;
  const feedLabel = loading ? "Reading all four markets…" : failed ? "Live sources unavailable"
    : !candidates.length ? "No current openings"
    : developments.length ? `${count(developments.length)} developing in the last hour`
    : latestPublication ? `Latest report · ${time(latestPublication)}`
    : feed?.attentionAvailable ? "No recent reports" : "Reporting unavailable";
  function choose(key: Filter) {
    if (shared) {
      const url = new URL(window.location.href);
      url.searchParams.delete("signal");
      url.searchParams.delete("report");
      window.history.replaceState(window.history.state, "", url);
      setShared(null);
    }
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
  const refresh = () => { setRevision(value => value + 1); };

  // One wake-up at the next expiry. No feed requests or model retries on a timer.
  const nextExpiry = Math.min(Date.parse(feed?.validUntil ?? "") || Infinity,
    opening?.until ?? Infinity);
  useEffect(() => {
    if (!Number.isFinite(nextExpiry)) return;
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
  }, [nextExpiry, opening]);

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
  function ask(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const text = question.trim().slice(0, 240);
    if (!text) return;
    setAsked(true);
    if (matches.length === 1 && !developmentScope(text)) void open(matches[0]!, text);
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

  return <><section className={`of-front ${variant === "app" ? "of-front-app" : ""}`} id="openings" aria-labelledby="openings-title" data-state={feedState} aria-busy={loading}>
    <div className="of-shell">
    <header className="of-intro">
      <div className="of-intro-copy">
        <div className="of-heading">
          <div className="of-kicker"><span /> Rarebird · Market signals</div>
          <Heading id="openings-title" className="of-title">What’s <span>developing?</span></Heading>
        </div>
        {variant === "home" && <><p className="of-lede">See fresh reports across stocks and crypto, then check the odds on Polymarket and Hyperliquid. <strong>Jev by TypeSafe AI</strong> scores the evidence. Open a signal for a closer look with <strong>GPT-6.3 Astra</strong> when the evidence supports it.</p>
        <div className="of-pipeline" aria-label="How a Rarebird opening works">
          <div className="of-pipeline-step"><span className="of-step-no">01</span><span className="of-step-icon"><Gauge size={16} aria-hidden="true" /></span><span><small>EVIDENCE</small><strong>Jev 1.16</strong><em>TypeSafe AI · typed judgment</em></span></div>
          <ArrowRight className="of-pipeline-arrow" size={18} aria-hidden="true" />
          <div className="of-pipeline-step"><span className="of-step-no">02</span><span className="of-step-icon"><BrainCircuit size={16} aria-hidden="true" /></span><span><small>SYNTHESIS</small><strong>GPT-6.3 Astra</strong><em>one falsifiable read</em></span></div>
          <div className="of-price-chip"><small>ONE OPENING</small><strong>{usd}</strong><span>free early access</span></div>
        </div></>}
        <form className="of-ask" role="search" onSubmit={ask}>
          <label htmlFor="of-question">Ask your own question</label>
          <div className="of-ask-field">
            <Search size={17} aria-hidden="true" />
            <input id="of-question" type="text" value={question} maxLength={240} autoComplete="off"
              placeholder="What’s hot in crypto?" aria-describedby="of-ask-hint"
              onChange={event => { setQuestion(event.target.value); setAsked(false); }} />
            <button type="submit" disabled={!question.trim() || loading}>Find &amp; open <ArrowUpRight size={15} aria-hidden="true" /></button>
          </div>
          <p id="of-ask-hint">Search a ticker or paste a market link. A single match opens a brief.</p>
        </form>
      </div>
      {variant === "home" && <div className="of-intro-aside" aria-hidden="true">
        <span className="of-orbit orbit-one" /><span className="of-orbit orbit-two" /><span className="of-orbit orbit-three" />
        <span className="of-orbit-core"><Sparkles size={21} /></span>
        <span className="of-orbit-label label-top">PRICE</span><span className="of-orbit-label label-right">EVIDENCE</span><span className="of-orbit-label label-left">JUDGMENT</span>
      </div>}
    </header>

    <div className="of-statusbar">
      <span role="status" className="of-status"><i aria-hidden="true" />{feedLabel}</span>
      <span className="of-status-meta">{feed ? `${time(feed.generatedAt)} · ${count(allCandidates.length)} signals${sources?.attention?.coverage.worker_status === "partial" ? " · Partial coverage" : ""}` : "One snapshot · no new model calls while reading."}</span>
      {variant === "app" && <a className="of-compare" href="#signals">Compare Polymarket &amp; Hyperliquid <ArrowRight size={16} aria-hidden="true" /></a>}
      <button className="of-refresh" type="button" aria-label="Refresh prediction feed" disabled={loading} onClick={refresh}><RefreshCw size={13} aria-hidden="true" />Refresh</button>
    </div>

    {!!allCandidates.length && <div className="of-filters" role="group" aria-label="Filter signals">
      {filters.filter(f => f.rows.length).map(f => <button key={f.key} type="button" aria-pressed={active.key === f.key}
        onClick={() => choose(f.key)}>{f.label}</button>)}
    </div>}
    {shared && !loading && !failed && <div className="of-shared" role="status">
      <span>{sharedCard ? "Shared signal · showing the latest snapshot" : "That signal is no longer in this snapshot. Check the current feed below."}</span>
      <button type="button" onClick={() => choose("top")}>View top signals</button>
    </div>}

    {asked && <div className="of-ask-results" aria-live="polite">
      <div className="of-ask-results-head"><span>YOUR QUESTION</span><strong>{question.trim().slice(0, 240)}</strong></div>
      {matches.length ? <>
        <p>{matches.length} matching opening{matches.length === 1 ? "" : "s"} in this snapshot. Choose the one you meant.</p>
        <div className="of-ask-matches">{matches.map(match => <button key={match.id} type="button" onClick={() => void open(match, question.trim())}>
          <span>{match.categoryLabel} · {match.subject}</span><strong>{match.title}</strong><small>{match.guidance.verdict} · {match.marketValue}</small>
        </button>)}</div>
      </> : <p>No current opening matches “{question.trim().slice(0, 100)}”. Rarebird answers only from the saved markets and accepted reporting in this snapshot. Try a ticker such as ETH, HYPE or AAPL, or the exact market question.</p>}
    </div>}

    {watchlist.length > 0 && <div className="of-watching" aria-label="Watched openings">
      <span className="of-watching-label"><Star size={12} aria-hidden="true" /> Watching · {watchlist.length} saved</span>
      <div className="of-watching-list">{watchlist.map(item => {
        const current = allCandidates.find(candidate => candidate.id === item.id);
        if (!current) return <span className="of-watch-gone" key={item.id}>{item.subject} · not in this snapshot</span>;
        const revised = item.title !== current.title;
        const changed = revised || current.guidance.verdict !== item.verdict || current.marketValue !== item.marketValue;
        return <button type="button" key={item.id} data-changed={changed || undefined} aria-label={`Open watched prediction ${item.subject}: ${current.title}`}
          onClick={() => void open(current, `Watching: ${item.title}`)}>
          <strong>{item.subject}</strong><span>{revised ? "Updated report" : item.verdict !== current.guidance.verdict ? `${item.verdict} → ${current.guidance.verdict}` : current.guidance.verdict}</span>
          <small>{item.marketValue !== current.marketValue ? `${item.marketValue} → ${current.marketValue}` : current.marketValue}</small>
        </button>;
      })}</div>
      <button className="of-watching-clear" type="button" onClick={() => setWatchlist([])}>Clear</button>
    </div>}

    {sourceNote && !loading && <p className="of-source-note">{sourceNote}</p>}
    {loading && !feed ? <LoadingSketch /> : failed ? <div className="of-empty" role="status">
      <strong>The opening feed is temporarily unavailable.</strong>
      <p>We could not read the live sources. No substitute prices or findings are shown. Refresh to try again.</p>
      <button type="button" className="of-empty-action" onClick={refresh}>Refresh the feed</button>
    </div> : !candidates.length ? <div className="of-empty" role="status">
      <strong>{sources ? "This snapshot has no fresh opening." : "Reading the live feed…"}</strong>
      <p>{sources ? "The saved evidence may have expired or coverage is partial. That is not a claim that nothing is happening. Refresh for the next snapshot." : "The feed is loading current market data and saved evidence."}</p>
      <button type="button" className="of-empty-action" onClick={refresh}>Refresh the feed</button>
    </div> : <>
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
        {opening.status === "loading" && <div className="of-opening-wait" role="status"><span className="of-thinking-dot" /><div><strong>The engine is opening this.</strong><p>Jev is checking the evidence. Astra can write a brief when the evidence is strong enough.</p></div></div>}
        {opening.status === "error" && <div className="of-opening-error" role="alert"><strong>No opening returned.</strong><p>{opening.error}</p><button type="button" className="of-empty-action" onClick={() => selected && open(selected, opening.question ?? null)}>Try this opening again</button></div>}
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
            <article><h5><span>Jev&rsquo;s typed read</span><small>{result.models.jev} · TypeSafe AI</small></h5><div className={`of-jev-verdict ${directionTone(insufficient ? "unclear" : result.jev.direction.value)}`}><span>{insufficient ? "Direction withheld" : result.jev.direction.label}</span><strong>{insufficient ? "Insufficient evidence" : result.jev.strength.label}</strong></div><p>{reading.jev_read}</p><small className="of-jev-note">Semantic evidence judgment — not event odds.</small></article>
            <article><h5><span>What would change it</span><small>falsification</small></h5><p>{reading.wrong_if}</p></article>
            <article className="of-watch"><h5><span>Watch next</span><small>{result.synthesis === "astra" ? `${reading.confidence} writer confidence · not calibrated` : "deterministic Jev-only read"}</small></h5><ol>{reading.watch.map(item => <li key={item}><Check size={13} aria-hidden="true" />{item}</li>)}</ol></article>
          </div>
          <footer className="of-opening-foot">
            <div className="of-model-pills"><span><i className="of-model-dot" /> Jev · {result.models.jev}</span>{result.synthesis === "astra"
              ? <span><i className="of-model-dot" /> GPT-6.3 Astra · via Vercel AI Gateway</span>
              : <span className="of-model-unavailable">GPT-6.3 Astra · no brief generated</span>}<span><Clock3 size={12} aria-hidden="true" /> {time(result.generated_at)}</span><span><ShieldCheck size={12} aria-hidden="true" /> Opening {result.quota.used} / {result.quota.limit} today</span></div>
            <details className="of-receipts"><summary>Receipts, typed probabilities &amp; source line</summary>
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
      <ol className="of-grid" aria-label="One prediction feed across stocks, crypto, Polymarket and Hyperliquid">
        {candidates.map((candidate, index) => <li key={candidate.id} className={candidate.id === opening?.id ? "is-selected" : undefined}>
          <article className={`of-card ${index === 0 ? "of-card-lead" : ""}`} data-tone={candidate.guidance.tone} data-kind={candidate.kind} data-phase={candidate.development?.phase}>
            <header className="of-card-top">
              <SignalMark candidate={candidate} />
              <div className="of-identity">
                <strong>{candidate.kind === "polymarket" ? candidate.categoryLabel : candidate.subject}</strong>
                <span>{candidate.kind === "polymarket" ? candidate.subject : candidate.categoryLabel}
                  {["stock", "crypto"].includes(candidate.kind) && candidate.subjectName !== candidate.subject && ` · ${candidate.subjectName}`}</span>
              </div>
              <ShareDiscovery signal={candidate} compact />
              <button type="button" className="of-save" aria-label={`Watch ${candidate.subject} signal`}
                aria-pressed={saved.has(candidate.id)} onClick={() => toggleWatch(candidate)}>
                <Star size={17} fill={saved.has(candidate.id) ? "currentColor" : "none"} aria-hidden="true" />
              </button>
            </header>
            {candidate.development && <div className="of-phase">
              {candidate.development.phase === "moving" ? "Move observed" : candidate.development.phase === "follow_up" ? "Follow-up" : "Developing"}
              {lastVisit && candidate.development.phase !== "moving" && Date.parse(candidate.development.published_at) > lastVisit
                && <strong>New since last visit</strong>}
            </div>}
            <h3><a href={candidate.href}>{candidate.title}</a></h3>
            {candidate.evidence[0] && (candidate.kind === "stock" || candidate.kind === "crypto") ?
              <div className="of-report"><a href={candidate.evidence[0].url} target="_blank" rel="noopener noreferrer">{candidate.evidence[0].source} ↗</a>
                <time dateTime={candidate.evidence[0].published_at}>{time(candidate.evidence[0].published_at)}</time></div>
              : <div className="of-report"><time dateTime={candidate.observedAt ?? undefined}>Observed {time(candidate.observedAt)}</time>
                {candidate.change && candidate.kind !== "stock" && candidate.kind !== "crypto" &&
                  <strong data-direction={candidate.changeDirection}>{candidate.change}{candidate.kind === "polymarket" ? " · 24h" : " · book change"}</strong>}
              </div>}
            {candidate.development
              ? <p className="of-check"><strong>Watch next</strong>{candidate.development.next_check}</p>
              : candidate.guidance.headline !== candidate.title && candidate.marketValue !== "No measured move" &&
                <p className="of-read">{candidate.guidance.headline}</p>}
            {candidate.development && candidate.evidence[0]?.scores ?
              <div className="of-facts">
                <div><small>PRICE MOVE</small><strong data-direction={candidate.changeDirection}>{candidate.change ?? "Unknown"}</strong></div>
                <div title="Jev score for new information in the report, out of 100"><small>NOVELTY</small><strong>{Math.round(candidate.evidence[0].scores.novelty * 100)}<small>/100</small></strong></div>
                <div title="Jev score for how much the development could matter, out of 100"><small>MATERIALITY</small><strong>{Math.round(candidate.evidence[0].scores.materiality * 100)}<small>/100</small></strong></div>
              </div> :
              <div className="of-metrics"><div><small>MARKET</small><strong data-direction={candidate.kind === "stock" || candidate.kind === "crypto" ? candidate.changeDirection : null}>{candidate.marketValue}</strong><span>{candidate.marketCaption}</span></div><div><small>SIGNAL</small><strong>{candidate.guidance.verdict}</strong><span>{candidate.guidance.qualityLabel !== "Developing" && `${candidate.guidance.qualityLabel} · `}{candidate.guidance.evidenceNote}</span></div></div>}
            <footer className="of-card-foot"><span className="of-card-risk">{candidate.development
              ? candidate.change ? `${candidate.marketCaption} · Jev evidence scores` : "No aligned price window · Jev evidence scores"
              : candidate.guidance.nextCheck}</span>
              <button type="button" className="of-open-button" aria-expanded={opening?.id === candidate.id} aria-label={`Open prediction for ${candidate.subject}: ${candidate.title}`} onClick={() => void open(candidate)} disabled={opening?.id === candidate.id && opening.status === "loading"}>
                {opening?.id === candidate.id && opening.status === "loading" ? "Opening…" : opening?.id === candidate.id && opening.result ? "Show opening" : "Open prediction"}<ArrowUpRight size={15} aria-hidden="true" />
              </button>
            </footer>
          </article>
        </li>)}
      </ol>
      <p className="of-footnote">Developing highlights recent, material reporting. Prices may already reflect the news. Browsing uses saved snapshots. Openings are free during early access, subject to a daily limit.</p>
    </>}
    </div>
  </section>
  {variant === "app" && <MarketBoard workspace snapshot={board} loading={loading} onRefresh={refresh} />}
  </>;
}
