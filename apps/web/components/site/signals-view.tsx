"use client";

import { createPortal } from "react-dom";
import { useEffect, useMemo, useRef, useState } from "react";
import { ArrowLeftRight, ArrowRight, ArrowUpRight, BarChart3, Check, ChevronDown, ChevronLeft, ChevronRight, Link2, ListFilter, Newspaper, RefreshCw, Search, Sparkles, X } from "lucide-react";
import { AttentionAssessmentFeedResponseSchema, type AttentionAssessmentFeedResponse } from "@rarebird/contracts/attention-assessment";
import KalshiBoard from "./kalshi-board";
import { pairedOdds } from "@/lib/paired-odds";
import { MarketBoard, venueSnapshot, type VenueSnapshot } from "./home-polymarket-feed";
import CompareOdds from "./compare-odds";
import { comparableMarket } from "@/lib/compare-odds";
import { publicSnapshotUrl } from "@/lib/public-snapshot-url";
import { workspaceAssetHref } from "@/lib/workspace-links";
import { collectedPredictionEvidence, predictionAttentionStories, predictionCandidates, predictionMarketHref, type KalshiFeed, type PredictionEvidence, type PredictionMarket } from "@/lib/prediction-evidence";
import { asPolymarketMarket, dedupeEvidence, filterVenueRows, hyperliquidAt, marketSelectionKey, marketUrlSearch, matchesMarketQuery, parseMarketUrl, polymarketSelectionKey, polymarketSide, venueEvidence, type MarketVenueFilter, type PolymarketVenueMarket, type VenueMarket } from "@/lib/market-workspace";
import { PredictionAttentionFeed } from "./prediction-attention-feed";
import HyperliquidMarketResearch from "./hyperliquid-market-research";
import PredictionEngineCard from "./prediction-engine";
import { polymarketGuidance } from "@/lib/investor-guidance";
import { traderTime } from "./trader-evidence-panel";
import "./trader-workspace.css";
import "./trader-refresh.css";
import PerpStrip from "./perp-strip";
import CryptoMark from "./crypto-mark";
import ShareDiscovery from "./share-discovery";
import { openPolymarketMarkets, POLYMARKET_SNAPSHOT_MS } from "@/lib/home-polymarket";
import "./signals-view.css";
import "./contract-depth.css";
import "./market-desk.css";
import "./prediction-desk.css";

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
const pct = (value: number | null | undefined) => value == null || !Number.isFinite(value) ? "—" : `${Math.round(value * 10000) / 100}%`;
const money = (value: number | null) => value == null ? "—" : new Intl.NumberFormat("en-US", { style: "currency", currency: "USD", notation: "compact", maximumFractionDigits: 1 }).format(value);
const move = (value: number | null) => value == null ? "Unavailable" : `${value > 0 ? "+" : ""}${(value * 100).toFixed(1)} pp`;
const storyKey = (row: PredictionEvidence) => `${row.beat_id}:${row.report_id}`;
const analysisKey = (market: PredictionMarket, stories: PredictionEvidence[]) => JSON.stringify([market, stories]);

function MarketIcon({ market }: { market: VenueMarket }) {
  const name = market.venue === "hyperliquid" ? market.ticker : market.question;
  const symbol = /\b(?:bitcoin(?! cash)|btc)\b/i.test(name) ? "BTC"
    : /\b(?:ethereum(?! classic)|eth)\b/i.test(name) ? "ETH"
    : /\b(?:[Ss]olana|SOL)\b/.test(name) ? "SOL"
    : /\bHYPE\b/.test(name) ? "HYPE" : null;
  return symbol ? <CryptoMark ticker={symbol} /> : <span className="pd-symbol" aria-hidden="true"><BarChart3 size={17} /></span>;
}

function MarketLink({ market, side }: { market: PolymarketVenueMarket; side: number }) {
  const [copy, setCopy] = useState<"idle" | "copied" | "manual">("idle");
  const path = `/app/markets?${marketUrlSearch({ venue: "polymarket", contract: market.selection_key, side, q: "" })}#market-research` as const;
  const outcome = market.outcomes[side]?.name;
  const url = () => new URL(path, window.location.origin).href;
  return <>{copy === "manual"
    ? <input className="pd-link" aria-label="Contract link" readOnly autoFocus value={url()} onFocus={event => event.currentTarget.select()} onBlur={() => setCopy("idle")} />
    : <button type="button" className="pd-link" onBlur={() => setCopy("idle")} onClick={async () => {
      try { await navigator.clipboard.writeText(url()); setCopy("copied"); }
      catch { setCopy("manual"); }
    }}>{copy === "copied" ? <Check size={15} /> : <Link2 size={15} />}<span aria-live="polite">{copy === "copied" ? "Copied" : "Copy link"}</span></button>}
    <ShareDiscovery key={path} compact view={{
      path, subject: "Polymarket", kind: "contract", description: outcome ? `${outcome} · ${market.question}` : market.question
    }} />
  </>;
}

export default function SignalsView({ hyperliquidEnabled = false }: { hyperliquidEnabled?: boolean }) {
  const [snapshot, setSnapshot] = useState<(VenueSnapshot<PredictionMarket> & { kalshi?: KalshiFeed; observedAt: string | null }) | null>(null);
  const [showBoard, setShowBoard] = useState(false);
  const hyperliquid = hyperliquidEnabled ? snapshot?.hyperliquid ?? null : null;
  const [feed, setFeed] = useState<AttentionAssessmentFeedResponse | null>(null);
  const [marketState, setMarketState] = useState("loading");
  const [feedState, setFeedState] = useState("loading");
  const [hyperState, setHyperState] = useState(hyperliquidEnabled ? "loading" : "disabled");
  const [now, setNow] = useState(0);
  const [revision, setRevision] = useState(0);
  const [query, setQuery] = useState("");
  const [searchSlot, setSearchSlot] = useState<HTMLElement | null>(null);
  const [mode, setMode] = useState("auto");
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [venueFilter, setVenueFilter] = useState<MarketVenueFilter>("all");
  const [sideIndex, setSideIndex] = useState(0);
  const [selectionNotice, setSelectionNotice] = useState<string | null>(null);
  const [urlReady, setUrlReady] = useState(false);
  const [requestedReport, setRequestedReport] = useState<{ id: string; request: number } | null>(null);
  const [assetsOpen, setAssetsOpen] = useState(false);
  const sheet = useRef<HTMLDialogElement>(null);
  const pickerButton = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    const take = () => {
      const state = parseMarketUrl(window.location.search);
      setQuery(state.q);
      setMode(state.q || state.contract ? "all" : "auto");
      setShowBoard(hyperliquidEnabled && state.venue === "all" && !state.contract);
      setVenueFilter(!hyperliquidEnabled && state.venue === "hyperliquid" ? "all" : state.venue);
      setSelectedId(state.contract); setSideIndex(state.side ?? 0);
    };
    take(); setUrlReady(true); setSearchSlot(document.getElementById("desk-search"));
    window.addEventListener("popstate", take);
    return () => window.removeEventListener("popstate", take);
  }, [hyperliquidEnabled]);
  useEffect(() => {
    const dialog = sheet.current;
    if (!assetsOpen || !dialog) return;
    const desktop = window.matchMedia("(min-width: 761px)");
    const closeOnResize = () => { if (desktop.matches) setAssetsOpen(false); };
    desktop.addEventListener("change", closeOnResize);
    dialog.showModal();
    return () => {
      desktop.removeEventListener("change", closeOnResize);
      dialog.close();
    };
  }, [assetsOpen]);
  useEffect(() => {
    const controller = new AbortController();
    setMarketState("loading"); setFeedState("loading"); setNow(Date.now()); if (hyperliquidEnabled) setHyperState("loading");
    fetch(hyperliquidEnabled ? "/api/markets?include=hyperliquid" : "/api/markets", { signal: controller.signal }).then(async response => {
      if (!response.ok) throw new Error();
      const body = await response.json();
      const kalshi: KalshiFeed | undefined = Array.isArray(body?.kalshi?.markets) ? body.kalshi : undefined;
      const next = venueSnapshot<PredictionMarket>(body) ?? (kalshi ? {
        markets: [], hyperliquid: null, polyFailed: true, loadedAt: Date.now(),
      } : null);
      if (!next || controller.signal.aborted) throw new Error();
      // The board can fall back to load time. Comparing prices requires a source timestamp.
      const observedAt = body?.polymarket?.generated_at ?? body?.generated_at;
      setSnapshot({ ...next, kalshi, observedAt: typeof observedAt === "string" && Date.parse(observedAt) === next.loadedAt ? observedAt : null });
      setMarketState(next.polyFailed ? "error" : "ready");
      if (hyperliquidEnabled) setHyperState(next.hyperliquid && next.hyperliquid.status !== "unavailable" ? "ready" : "error");
      setNow(Date.now());
    }).catch(() => { if (!controller.signal.aborted) { setSnapshot(null); setMarketState("error"); if (hyperliquidEnabled) setHyperState("error"); } });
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
    if (!feed && !snapshot) return;
    const deadlines = [
      ...(snapshot && !snapshot.polyFailed ? [new Date(snapshot.loadedAt + POLYMARKET_SNAPSHOT_MS).toISOString()] : []),
      ...(snapshot?.kalshi?.markets.map(m => m.valid_until) ?? []),
      ...(Array.isArray(snapshot?.kalshi?.crypto) ? snapshot.kalshi.crypto.flatMap(m => m ? [m.valid_until, m.close_time] : []) : []),
      ...(snapshot?.markets.flatMap(m => {
        const pair = m.kalshi_match && snapshot.observedAt && pairedOdds(m, snapshot.observedAt, now);
        return pair ? [new Date(pair.deadline).toISOString()] : [];
      }) ?? []),
      ...(snapshot?.markets.flatMap(row => row?.end_date ? [row.end_date] : []) ?? []),
      ...(feed ? [feed.valid_until, ...feed.ranking.flatMap(row => [row.expires_at, ...row.news.map(n => new Date(Date.parse(n.published_at) + 43_200_000).toISOString())]), ...(feed.news_discoveries ?? []).flatMap(row => [row.expires_at, new Date(Date.parse(row.report.published_at) + 43_200_000).toISOString()])] : []),
      ...(hyperliquid ? [hyperliquid.valid_until, ...hyperliquid.contracts.flatMap(row => [row.expiry, row.valid_until])] : []),
    ];
    const next = Math.min(...deadlines.map(Date.parse).filter(at => at > now));
    if (!Number.isFinite(next)) return;
    const expire = () => setNow(Date.now());
    const check = () => { if (!document.hidden && Date.now() >= next) expire(); };
    const timer = window.setTimeout(expire, Math.min(2_147_483_647, Math.max(0, next - Date.now() + 1)));
    document.addEventListener("visibilitychange", check);
    return () => { window.clearTimeout(timer); document.removeEventListener("visibilitychange", check); };
  }, [feed, snapshot, hyperliquid, now]);
  const currentTime = now || Date.now();
  const markets = useMemo(() => openPolymarketMarkets(snapshot?.markets ?? [], currentTime), [snapshot, currentTime]);
  const evidence = useMemo(() => collectedPredictionEvidence(feed, currentTime), [feed, currentTime]);
  const activeHyperliquid = useMemo(() => hyperliquidAt(hyperliquid, currentTime), [hyperliquid, currentTime]);
  const polymarketRows = useMemo(() => markets.map(market => ({ market: asPolymarketMarket(market), stories: dedupeEvidence(predictionCandidates(market, evidence)) }))
    .sort((a, b) => Number(b.stories.length > 0) - Number(a.stories.length > 0) || Math.max(0, ...b.stories.map(s => s.attention?.score ?? 0)) - Math.max(0, ...a.stories.map(s => s.attention?.score ?? 0)) || (b.market.volume_24h ?? 0) - (a.market.volume_24h ?? 0)), [markets, evidence]);
  const hyperliquidRows = useMemo(() => (activeHyperliquid?.contracts ?? []).map(contract => ({ market: contract, stories: venueEvidence(contract, evidence) })), [activeHyperliquid, evidence]);
  const rows = useMemo(() => [...hyperliquidRows, ...polymarketRows], [polymarketRows, hyperliquidRows]);
  const venueRows = filterVenueRows(rows, venueFilter);
  const attentionStories = useMemo(() => predictionAttentionStories(polymarketRows, evidence), [polymarketRows, evidence]);
  // An outcome with a valid book is useful even before it has a matched headline.
  const results = venueRows.filter(row => matchesMarketQuery(row.market, query, row.stories));
  const withNews = results.filter(row => row.stories.length);
  const activeMode = mode === "auto" ? (!hyperliquidEnabled && withNews.length ? "news" : "all") : mode;
  const visible = activeMode === "all" ? results : withNews;
  // This is a topic match from the saved evidence, not a judgment on settlement.
  const spotlight = showBoard && !query && venueFilter === "all" && feedState === "ready" && marketState === "ready"
    ? attentionStories.find(story => story.contracts.length) : undefined;
  const question = spotlight?.contracts[0];
  const leadOutcome = question?.outcomes[0];
  const comparison = useMemo(() => {
    if (!showBoard || !snapshot || !query) return snapshot;
    return {
      ...snapshot,
      markets: markets.filter(market => matchesMarketQuery(asPolymarketMarket(market), query)),
      hyperliquid: activeHyperliquid && {
        ...activeHyperliquid,
        contracts: activeHyperliquid.contracts.filter(market => matchesMarketQuery(market, query)),
      },
    };
  }, [showBoard, snapshot, markets, activeHyperliquid, query]);
  const selected = visible.find(row => marketSelectionKey(row.market) === selectedId) ?? visible[0];
  const currentIndex = selected ? visible.indexOf(selected) : -1;
  const selectedKey = selected ? marketSelectionKey(selected.market) : null;
  const marketList = useRef<HTMLDivElement>(null);
  useEffect(() => {
    // Reveal the selected row when stepping through results without scrolling the page.
    const list = marketList.current;
    const item = list?.querySelector<HTMLElement>('[data-selected="true"]');
    if (!list || !item || !list.clientHeight) return;
    const viewport = list.getBoundingClientRect(), row = item.getBoundingClientRect();
    if (row.top < viewport.top) list.scrollTop += row.top - viewport.top;
    else if (row.bottom > viewport.bottom) list.scrollTop += row.bottom - viewport.bottom;
  }, [selectedKey, currentIndex, assetsOpen]);
  const effectiveSide = !selected ? 0 : selected.market.venue === "polymarket"
    ? polymarketSide(selected.market.outcomes, sideIndex) : selected.market.side_index;
  const rowsReady = marketState !== "loading" && (!hyperliquidEnabled || hyperState !== "loading");
  const hashScrolled = useRef(false);
  useEffect(() => {
    if (!rowsReady) return;
    if (selectedId && !rows.some(row => marketSelectionKey(row.market) === selectedId)) setSelectionNotice("That saved contract is not in this current snapshot. It may have expired or coverage may be limited; showing another available market.");
    if (selected && selectedKey && selectedId !== selectedKey) { setSelectedId(selectedKey); setSideIndex(effectiveSide); }
  }, [rowsReady, selectedId, rows, selected, selectedKey, effectiveSide]);
  useEffect(() => {
    if (hashScrolled.current || !selected || !rowsReady) return;
    const id = selected.market.venue === "hyperliquid" ? "hyperliquid-contract" : "market-research";
    if (window.location.hash !== "#" + id) return;
    const target = document.getElementById(id);
    if (!target) return;
    hashScrolled.current = true;
    target.focus({ preventScroll: true });
    target.scrollIntoView({ block: "start" });
  }, [selected, rowsReady]);
  useEffect(() => {
    if (!urlReady || !rowsReady) return;
    // Keep an unfiltered visit reloadable as the board until a market is chosen.
    if (showBoard && venueFilter === "all" && !query && mode === "auto" && !requestedReport && !window.location.search) return;
    const search = marketUrlSearch({ venue: venueFilter, contract: selectedKey, side: selectedKey ? effectiveSide : null, q: query });
    const hash = window.location.hash;
    const target = hash === "#market-research" || hash === "#hyperliquid-contract"
      ? !selectedKey ? "" : selectedKey.startsWith("hyperliquid:") ? "#hyperliquid-contract" : "#market-research"
      : hash;
    const next = window.location.pathname + (search ? `?${search}` : "") + target;
    if (window.location.pathname + window.location.search + window.location.hash !== next) window.history.replaceState(window.history.state, "", next);
  }, [urlReady, rowsReady, venueFilter, selectedKey, effectiveSide, query, showBoard, mode, requestedReport]);
  const polyStale = !!snapshot && !snapshot.polyFailed && currentTime >= snapshot.loadedAt + POLYMARKET_SNAPSHOT_MS;
  const hyperExpired = !!hyperliquid && hyperliquid.status !== "unavailable" && currentTime >= Date.parse(hyperliquid.valid_until);
  const choose = (id: string | null) => { setSelectedId(id); setSideIndex(0); setSelectionNotice(null); setAssetsOpen(false); setRequestedReport(null); };
  const openCandidate = (id: string, reportId: string) => {
    setQuery(""); setMode("all"); setShowBoard(false);
    setSelectedId(polymarketSelectionKey(id)); setSideIndex(0); setSelectionNotice(null); setAssetsOpen(false);
    if (venueFilter === "hyperliquid") setVenueFilter("all");
    setRequestedReport(previous => ({ id: reportId, request: (previous?.request ?? 0) + 1 }));
  };
  const focusSection = (id: string) => requestAnimationFrame(() => {
    const target = document.getElementById(id);
    target?.focus({ preventScroll: true });
    target?.scrollIntoView({ block: "start" });
  });
  // Regular clicks reuse the loaded market and evidence. Modified clicks keep the shareable URL.
  const openBoardLink = (event: React.MouseEvent<HTMLDivElement>) => {
    if (event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
    const link = event.target instanceof Element ? event.target.closest("a") : null;
    if (!link || link.origin !== location.origin || link.pathname !== location.pathname) return;
    if (!link.search) return;
    event.preventDefault();
    const { contract, venue, q } = parseMarketUrl(link.search);
    setVenueFilter(venue); setQuery(q); setMode("all");
    choose(contract);
    setShowBoard(!!q && !contract);
    hashScrolled.current = true;
    window.history.replaceState(window.history.state, "", link.href);
    focusSection(link.hash.slice(1) || "market-desk");
  };
  function stepMarket(delta: number) {
    const row = visible[currentIndex + delta];
    if (!row) return;
    // Keep the controls in place while stepping through the loaded contracts.
    setMode(activeMode);
    choose(marketSelectionKey(row.market));
  }
  function closePicker() {
    sheet.current?.close();
    setAssetsOpen(false);
    pickerButton.current?.focus({ preventScroll: true });
  }
  const picker = <aside id="prediction-market-list" className="tw-watchlist" data-open={assetsOpen || undefined} aria-label="Prediction market list">
    <div className="tw-watchlist-tabs">
      <button className="tw-sheet-close" aria-label="Close market list" onClick={closePicker}><X size={16} /></button>
      <button aria-pressed={activeMode === "all"} onClick={() => setMode("all")}>All markets</button>
      <button aria-pressed={activeMode === "news"} onClick={() => setMode("news")}><Newspaper size={14} />With news</button>
    </div>
    <div className="tw-list" ref={marketList} data-lenis-prevent>
      {visible.map(({ market: m, stories }) => {
        const id = marketSelectionKey(m);
        return <div className="tw-list-row" data-selected={selectedKey === id} key={id}>
          <button className="prediction-market-choice" aria-pressed={selectedKey === id} onClick={() => {
            setMode(activeMode); choose(id);
            if (assetsOpen) {
              setShowBoard(false);
              focusSection(m.venue === "hyperliquid" ? "hyperliquid-contract" : "market-research");
            }
          }}>
            <MarketIcon market={m} />
            <span className="pd-question">
              <small className="desk-venue" data-venue={m.venue}>{m.venue === "hyperliquid" ? "Hyperliquid" : "Polymarket"}
                {!!stories.length && <span><Newspaper size={11} aria-hidden="true" />{stories.length} {stories.length === 1 ? "report" : "reports"}</span>}
              </small>
              <strong>{m.question}</strong>
            </span>
            <span className="pd-row-quote">{m.venue === "hyperliquid"
              ? <><b>{m.quote ? `${m.quote.midpoint_cents.toFixed(1)}¢` : "—"}</b><small>{m.side_label} mid</small></>
              : <><b>{pct(m.outcomes[0]?.price)}</b><small>{m.outcomes[0]?.name}</small></>}
            </span>
          </button>
        </div>;
      })}
      {!visible.length && <div className="tw-empty">{marketState === "loading" ? "Loading markets…" : venueFilter === "hyperliquid" && hyperState === "error" ? "Hyperliquid snapshot unavailable. Polymarket remains independent." : venueFilter === "polymarket" && marketState === "error" ? "Polymarket snapshot unavailable. Hyperliquid remains independent." : marketState === "error" && hyperState !== "ready" ? "Markets unavailable. Refresh to retry." : activeMode === "news" ? "No matching reports right now. Clear the news filter." : query || venueFilter !== "all" ? "No markets match this search or venue filter." : "No markets in this snapshot."}</div>}
    </div>
  </aside>;
  const search = <div className="desk-search-field prediction-search" role="search">
    <Search size={19} aria-hidden="true" />
    <input aria-label="Search prediction markets" placeholder="Search markets or news" maxLength={80} enterKeyHint="search"
      value={query} onChange={event => {
        setQuery(event.target.value); setShowBoard(false); setSelectionNotice(null); setSideIndex(0); setRequestedReport(null);
      }}
      onKeyDown={event => {
        if (event.key === "Escape") setQuery("");
        if (event.key === "Enter" && selected) focusSection(selected.market.venue === "polymarket" ? "market-research" : "hyperliquid-contract");
      }} />
    {query ? <button type="button" aria-label="Clear search" onClick={() => setQuery("")}><X size={16} /></button> : <kbd>/</kbd>}
  </div>;
  return <>
    <div id="market-desk" tabIndex={-1} className="tw-terminal prediction-terminal">
    {searchSlot && createPortal(search, searchSlot)}
    <div className="pd-toolbar">
      <div className="pd-title">
        <div className="tw-workspace-label">Browse contracts</div>
        <p>Compare the news with the odds.</p>
      </div>
      <div className="tw-command">
      <button ref={pickerButton} className="tw-assets-trigger" aria-label="Choose market" aria-haspopup="dialog" aria-expanded={assetsOpen} aria-controls="prediction-market-list" onClick={() => setAssetsOpen(true)}><ListFilter size={17} /><span>Markets</span></button>
      <button className="tw-refresh" disabled={!rowsReady || feedState === "loading"} onClick={() => setRevision(r => r + 1)} aria-label="Refresh"><RefreshCw size={16} /><span>Refresh</span></button>
    </div>
    {hyperliquidEnabled && <div className="prediction-venue-bar">
      <div className="prediction-venue-tabs" role="group" aria-label="Venue filter">
        {([["all", "All venues"], ["polymarket", "Polymarket"], ["hyperliquid", "Hyperliquid"]] as [MarketVenueFilter, string][]).map(([value, label]) =>
          <button type="button" key={value} aria-pressed={venueFilter === value} onClick={() => {
            setVenueFilter(value); setShowBoard(false); setMode("all"); setSelectionNotice(null); setRequestedReport(null);
          }}>{label}</button>)}
      </div>
      <button type="button" className="venue-compare" aria-expanded={showBoard} onClick={() => {
        setShowBoard(!showBoard);
        if (!showBoard) focusSection("market-desk");
      }}>{showBoard ? "Hide comparison" : "Compare feeds"}<ChevronDown size={15} aria-hidden="true" /></button>
      <span role="status">{hyperExpired ? "Hyperliquid observations expired · Refresh for a fresh book" : hyperState === "loading" ? "Reading saved venue snapshot…" : hyperState === "error" ? "Hyperliquid snapshot unavailable · Polymarket remains independent" : hyperState === "ready" && hyperliquid ? `${activeHyperliquid?.contracts.length ?? 0} HIP-4 · ${activeHyperliquid?.perps.length ?? 0} ${activeHyperliquid?.perps.length === 1 ? "perp" : "perps"} · ${hyperliquid.status === "partial" ? "Partial coverage" : "Saved snapshot"}` : "Venue snapshots are read independently"}</span>
    </div>}
    </div>
    {spotlight && question && <button type="button" className="pd-pair" onClick={() => openCandidate(question.id, spotlight.report_id)}>
      <span>
        <small><Newspaper size={15} aria-hidden="true" />{spotlight.source} · <time dateTime={spotlight.published_at}>{traderTime(spotlight.published_at)}</time></small>
        <strong>{spotlight.title}</strong>
      </span>
      <span>
        <small>Related on Polymarket</small>
        <strong>{question.question}</strong>
      </span>
      <span className="pd-pair-action">
        {leadOutcome && !polyStale && <span className="pd-pair-quote">{leadOutcome.name} <b>{pct(leadOutcome.price)}</b></span>}
        <span className="pd-compare-story">Compare <ArrowRight size={16} aria-hidden="true" /></span>
      </span>
    </button>}
    {snapshot?.kalshi && (!hyperliquidEnabled || showBoard) && venueFilter === "all" && !query.trim() && mode !== "news" &&
      <KalshiBoard data={snapshot.kalshi} markets={markets} observedAt={snapshot.observedAt} now={currentTime} />}
    {showBoard && <div className="desk-compare" onClick={openBoardLink}>
      <MarketBoard workspace terminal snapshot={comparison} loading={!rowsReady} onRefresh={() => setRevision(r => r + 1)}
        perpLinks={perps => <PerpStrip rows={perps} selected={query} />} />
      {query && <p className="desk-related">Related only · Check each venue’s settlement rules and expiry.</p>}
    </div>}
    {polyStale && venueFilter !== "hyperliquid" && <p className="pd-stale" role="status">Polymarket prices are over five minutes old. Refresh for the latest snapshot.</p>}
    {selectionNotice && <p className="tw-selection-notice" role="status">{selectionNotice}</p>}
    <div className="pd-results">
      <div role="status">{rowsReady ? <>{visible.length} {visible.length === 1 ? "market" : "markets"}{query.trim() && " found"}</> : "Reading markets…"}</div>
      <button type="button" className="pd-news-filter" aria-pressed={activeMode === "news"} aria-label="Only markets with news"
        disabled={activeMode !== "news" && !withNews.length}
        onClick={() => { setMode(activeMode === "news" ? "all" : "news"); setRequestedReport(null); }}>
        <Newspaper size={15} aria-hidden="true" />
        {feedState === "loading" ? "Checking news…" : feedState === "error" ? "News unavailable" : `${withNews.length} with news`}
        {activeMode === "news" && <X size={14} aria-hidden="true" />}
      </button>
      {visible.length > 1 && <div className="pd-stepper" role="group" aria-label="Browse markets">
        <button type="button" aria-label="Previous market" disabled={currentIndex <= 0} onClick={() => stepMarket(-1)}><ChevronLeft size={18} /></button>
        <span aria-live="polite">{currentIndex + 1}/{visible.length}</span>
        <button type="button" aria-label="Next market" disabled={currentIndex === visible.length - 1} onClick={() => stepMarket(1)}><ChevronRight size={18} /></button>
      </div>}
    </div>
    <div className="tw-layout">
      {assetsOpen ? <dialog className="pd-market-sheet" ref={sheet} aria-label="Choose a prediction market"
        onCancel={closePicker} onClick={event => { if (event.target === event.currentTarget) closePicker(); }}>
        {picker}
      </dialog> : picker}
      {selected ? selected.market.venue === "hyperliquid"
        ? <HyperliquidMarketResearch key={marketSelectionKey(selected.market)} contract={selected.market} evidence={selected.stories} feedState={feedState} />
        : <MarketResearch key={analysisKey(selected.market, selected.stories)} loadedAt={snapshot!.loadedAt} observedAt={snapshot!.observedAt} stale={polyStale} market={selected.market} stories={selected.stories} feedState={feedState} requestedReport={requestedReport} sideIndex={effectiveSide} onSideChange={index => { setMode(activeMode); setSideIndex(index); setRequestedReport(null); }} />
        : <div className="tw-asset-window"><div className="tw-empty">{!rowsReady ? <span className="rb-loading-mark">Loading markets…</span>
          : <><strong>{query ? "No contracts match this search." : "No available contracts in this view."}</strong>
          <p>{hyperExpired ? "The last book has expired. Refresh for a newer snapshot." : "Try another asset, venue or filter."}</p>
          <button type="button" className="desk-reset" onClick={() => { setVenueFilter("all"); setQuery(""); setMode("all"); setShowBoard(hyperliquidEnabled); }}>Browse all venues</button></>}</div></div>}
    </div>
    <PredictionAttentionFeed stories={attentionStories} feedState={feedState} marketState={marketState} onOpen={openCandidate} />
    <footer className="tw-statusbar"><span>A price move alone cannot confirm a story’s impact</span></footer>
  </div>
  </>;
}

function MarketResearch({ market: m, stories, loadedAt, observedAt, stale, feedState, requestedReport, sideIndex, onSideChange }: { loadedAt: number; observedAt: string | null; stale: boolean; market: PolymarketVenueMarket; stories: PredictionEvidence[]; feedState: string; requestedReport: { id: string; request: number } | null; sideIndex: number; onSideChange: (index: number) => void }) {
  const key = analysisKey(m, stories);
  const selectedSide = polymarketSide(m.outcomes, sideIndex), outcome = m.outcomes[selectedSide];
  const [judge, setJudge] = useState<Judge | null>(() => analyses.get(key) ?? null);
  const [selectedStory, setSelectedStory] = useState<string | null>(null);
  const pair = observedAt && !stale ? pairedOdds(m, observedAt, Date.now()) : null;
  const [comparing, setComparing] = useState(false);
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
  const storyFit = story && fit(story);
  const relatedStory = !judge || (storyFit && storyFit.relevance >= .65 && storyFit.exact_market_match >= .65) ? story : undefined;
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
  const guidance = polymarketGuidance(m, selectedSide, stories, judge ? { summary: judge.summary, linkedCount: matched } : null);
  const moveDirection = selectedSide || !m.price_change_1d ? "flat" : m.price_change_1d > 0 ? "up" : "down";
  const displayedMove = !selectedSide && m.price_change_1d != null;
  const snapshotTime = new Date(loadedAt).toISOString();
  const contractLink = predictionMarketHref(m);
  return <article ref={research} id="market-research" tabIndex={-1} className="tw-asset-window" aria-label="Selected prediction market">
    <header className="pd-header">
      <div className="pd-path">
        <MarketIcon market={m} /><strong>Polymarket</strong>
        <time dateTime={snapshotTime} data-stale={stale}>{stale && "Stale · "}{snapshotTime.slice(11, 16)} UTC</time>
        <MarketLink key={selectedSide} market={m} side={selectedSide} />
      </div>
      <div className="pd-feature">
        <div>
          <h1>{m.question}</h1>
          <div className="pd-context">
            {m.end_date && <time dateTime={m.end_date}>Closes {new Date(m.end_date).toLocaleDateString("en-US", {month: "short", day: "numeric", year: "numeric", timeZone: "UTC"})} UTC</time>}
            {contractLink && <a href={contractLink} target="_blank" rel="noopener noreferrer">Open contract <ArrowUpRight size={14} /></a>}
          </div>
        </div>
        {outcome && <div className="pd-odds">
          <svg viewBox="0 0 120 74" aria-hidden="true">
            <path d="M7 64a53 53 0 0 1 106 0" pathLength="100" />
            <path d="M7 64a53 53 0 0 1 106 0" pathLength="100" strokeDasharray={`${outcome.price * 100} 100`} />
          </svg>
          <strong>{pct(outcome.price)}</strong>
          <span>{outcome.name}</span>
          {displayedMove && <small data-direction={moveDirection}>{move(m.price_change_1d)} · 24h</small>}
        </div>}
      </div>
      <div className="prediction-outcomes" role="group" aria-label="Selected outcome">
        {m.outcomes.map((option, index) => <button type="button" key={option.name} data-side={option.name.toLowerCase()}
          aria-pressed={selectedSide === index} onClick={() => onSideChange(index)}>
          {option.name}<strong>{pct(option.price)}</strong>
        </button>)}
      </div>
      {observedAt && comparableMarket(m) && <>
        {!stale && <button className="odds-compare-trigger" type="button" aria-label="Compare with Kalshi" aria-describedby="odds-side" aria-haspopup="dialog" onClick={() => setComparing(true)}>
          <ArrowLeftRight size={17} aria-hidden="true" /> Compare with Kalshi
          <small id="odds-side">{pair ? "Yes ask " + pair.kalshiAsk + "¢ · " + (pair.gap > 0 ? "+" : "") + pair.gap + " pp" + (pair.ruleNote ? " · Rules differ" : "") : "Yes prices"}</small>
        </button>}
        {comparing && <CompareOdds inResearch market={m} observedAt={observedAt} report={relatedStory} onClose={() => setComparing(false)} />}
      </>}
    </header>
    <dl className="pd-stats" aria-label="Market snapshot">
      <Stat label="24h volume" value={money(m.volume_24h)} />
      <Stat label="Liquidity" value={money(m.liquidity)} />
      <Stat label="Best bid / ask" value={`${pct(m.best_bid)} / ${pct(m.best_ask)}`} />
    </dl>
    <div className="tw-evidence-grid">
      <section className="tw-news" aria-label="Collected news and market-fit judgments">
        <header className="tw-section-title"><h2>Related news <span>{stories.length}</span></h2><button className="tw-quiet-button" onClick={analyze} disabled={busy || !stories.length || !!judge}><Sparkles size={12} />{busy ? "Checking…" : judge ? "Market fit checked" : "Check market fit"}</button></header>
        <div className="tw-coverage-line"><span>Last 12 hours</span><span>{judge ? `${matched} ${matched === 1 ? "report matches" : "reports match"} the rules` : "Market fit not checked"}</span></div>
        <div className="tw-news-columns prediction-news-columns" aria-hidden="true"><span>Report</span><span>Fit</span><span>Novelty</span><span>Impact</span></div>
        <div className="tw-headlines">{stories.map(row => { const result = fit(row); const linked = result && result.relevance >= .65 && result.exact_market_match >= .65; return <button className="tw-headline prediction-headline" key={storyKey(row)} aria-pressed={storyKey(story ?? row) === storyKey(row)} onClick={() => setSelectedStory(storyKey(row))}><span><span className="tw-headline-meta">{row.source} · {row.ticker} · {traderTime(row.published_at)}</span><strong>{row.title}</strong><small>{result ? linked ? "AI-linked to this resolution" : "Not a resolution match" : "Matched by asset"}</small></span><span>{pct(result?.relevance)}</span><span>{pct(row.scores.novelty)}</span><span>{pct(row.scores.materiality)}</span></button>; })}{!stories.length && <div className="tw-empty"><strong>{feedState === "error" ? "Collected news is unavailable" : feedState === "loading" ? "Loading stored reporting…" : "No recent reports match this market"}</strong><p>Try a different contract or refresh the feed.</p></div>}</div>
        {error && <p className="tw-small-note" role="status">{error}</p>}
        {!!stories.length && <p className="pd-caption">Novelty and impact describe the news about the asset. {judge ? "Fit measures how closely a report addresses this question." : "Use Check market fit to see which reports address the settlement rules."}</p>}
        <details className="pd-read" key={judge ? "checked" : "unchecked"} open={!!judge}>
          <summary>{judge ? "Market fit analysis" : "How to read this market"}<ChevronDown size={16} aria-hidden="true" /></summary>
          <PredictionEngineCard guidance={guidance} />
        </details>
        <section className="prediction-rules">
          <h2>Resolution rules</h2>
          <p>{m.description ?? "See Polymarket for the contract rules."}</p>
          {m.resolution_source && <small>Resolution source · {m.resolution_source}</small>}
        </section>
      </section>
      <aside className="tw-inspector" aria-label="Report intelligence and attention provenance">
        <div className="tw-section-title"><h2>Report details</h2></div>
        {story ? <><div className="tw-score-grid"><Score label={`Asset identity · ${story.ticker}`} value={pct(story.scores.identity)} /><Score label="Asset relevance" value={pct(story.scores.relevance)} /><Score label="Market resolution fit" value={pct(fit(story)?.relevance)} /><Score label="Asset attention" value={story.attention ? `${story.attention.score}/100` : "Not assessed"} /></div>
          <p className="tw-explanation">{story.attention?.what_changed}</p>
          <p className="tw-explanation">{story.attention?.why_now}</p>
          <p className="tw-model-note">Attention measures interest in {story.ticker}. Market fit measures whether a report addresses this contract. Neither predicts the outcome.</p>
          <a className="tw-source-link" href={story.url} target="_blank" rel="noopener noreferrer">Read original report <ArrowUpRight size={13} /></a>
          <a className="tw-source-link" href={workspaceAssetHref(story.beat_id)}>Open {story.ticker} workspace <ArrowUpRight size={13} /></a>
          <details className="pd-read">
            <summary>Source &amp; provenance<ChevronDown size={16} aria-hidden="true" /></summary>
            <dl className="tw-metadata">
              <Meta label="Publisher" value={story.source} />
              <Meta label="Published" value={traderTime(story.published_at)} />
              <Meta label="Asset score model" value={story.model ?? "Not supplied"} />
              <Meta label="Asset scored" value={traderTime(story.scored_at)} />
              <Meta label="Attention finding" value={story.attention?.finding.replaceAll("_", " ") ?? "Not assessed"} />
              <Meta label="Report ID" value={story.report_id} />
              <Meta label="Asset score hash" value={story.request_hash ?? "Not supplied"} />
            </dl>
          </details>
        </> : <p className="tw-empty">Choose a market with news to see report details.</p>}
        {judge && <><div className="tw-section-title"><h2>Prediction analysis</h2></div><dl className="tw-metadata"><Meta label="Model" value={judge.model} /><Meta label="Materiality" value={judge.results.materiality?.label ?? "Unavailable"} /><Meta label="Direction · first outcome" value={judge.results.direction?.value ?? "Unclear"} /><Meta label="Confidence" value={judge.results.confidence?.label ?? "Unavailable"} /><Meta label="Request hash" value={judge.request_hash} /></dl></>}
      </aside>
    </div>
  </article>;
}
function Stat({ label, value }: { label: string; value: string }) { return <div><dt>{label}</dt><dd>{value}</dd></div>; }
function Score({ label, value }: { label: string; value: string }) { return <div><span>{label}</span><strong>{value}</strong></div>; }
function Meta({ label, value }: { label: string; value: string }) { return <div><dt>{label}</dt><dd className="tw-code">{value}</dd></div>; }
