"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { ArrowUpRight, ChevronLeft, ChevronRight, RefreshCw, Newspaper } from "lucide-react";
import { buildOpeningFeed, type OpeningCandidate } from "@/lib/prediction-openings";
import { newsCoverage } from "@/lib/news-coverage";
import { HomeAssetAttentionPanel } from "./home-asset-attention";
import { MarketBoard, venueSnapshot } from "./home-polymarket-feed";
import { useOpeningSnapshot } from "./use-opening-snapshot";
import { derivatives, isDeveloping, storyCue, storyIndex, storyPairing, storyPriceWatch } from "@/lib/signal-desk";
import CryptoMark from "./crypto-mark";
import { SignalMark } from "./asset-mark";
import ShareDiscovery from "./share-discovery";

const tabs = ["Top stories", "Polymarket", "Compare venues", "Stocks & crypto"] as const;
const shortLabels = ["Top", "Polymarket", "Venues", "Assets"];
const utc = (at: string) => new Date(at).toISOString().slice(11, 16) + " UTC";

// Each card leads with a different story. Keep the existing evidence order on each contract.
export function distinctMarkets(rows: OpeningCandidate[]) {
  const seen = new Set<string>();
  return rows.filter(row => {
    const report = row.evidence[0];
    if (row.kind !== "polymarket" || !report || seen.has(report.report_id)) return false;
    seen.add(report.report_id);
    return true;
  }).slice(0, 12);
}

type Position = ReturnType<typeof derivatives>["positions"][number];

const coinNames: Record<string, string> = { BTC: "Bitcoin", ETH: "Ethereum", SOL: "Solana", HYPE: "Hyperliquid" };

function PriceStrip({ positions, loading }: { positions: Position[]; loading: boolean }) {
  const [picked, setPicked] = useState("BTC");
  const touch = useRef<{ x: number; y: number } | null>(null);
  const count = positions.length;
  if (!count) return <div className="flight-venues">
    {loading ? <span role="status">Reading markets…</span> : <>
      <a href="/app/markets?venue=polymarket">Polymarket <ArrowUpRight size={16} /></a>
      <a href="/app/markets?venue=hyperliquid">Hyperliquid <ArrowUpRight size={16} /></a>
    </>}
  </div>;
  const active = Math.max(0, positions.findIndex(p => p.ticker === picked));
  const select = (offset: number) => setPicked(positions[(active + count + offset) % count]!.ticker);
  const current = positions[active]!;
  // Put the focused card in the middle. Navigation only reorders the current snapshot.
  const cards = count === 1 ? [0] : count === 2 ? [-1, 0] : [-1, 0, 1];
  return <nav className="flight-tape" aria-label="Hyperliquid perpetual prices">
    <div className="flight-stack" data-count={cards.length}
      onTouchStart={event => {
        const point = event.touches[0];
        touch.current = event.touches.length === 1 && point ? { x: point.clientX, y: point.clientY } : null;
      }}
      onTouchEnd={event => {
        const start = touch.current, end = event.changedTouches[0];
        touch.current = null;
        if (!start || !end || count < 2) return;
        const dx = end.clientX - start.x;
        if (Math.abs(dx) > Math.max(42, Math.abs(end.clientY - start.y) * 1.6)) select(dx < 0 ? 1 : -1);
      }}>
      {cards.filter(Boolean).map(offset => {
        const side = positions[(active + count + offset) % count]!;
        const Arrow = offset < 0 ? ChevronLeft : ChevronRight;
        return <button key={side.id} className="flight-side" type="button" data-side={offset < 0 ? "left" : "right"}
          aria-label={`Show ${side.ticker} chart`} onClick={() => select(offset)}>
          <CryptoMark ticker={side.ticker} /><Arrow size={19} aria-hidden="true" />
        </button>;
      })}
      {cards.map(offset => {
        const row = positions[(active + count + offset) % count]!;
        const history = row.minuteCloses;
        const closes = history?.closes;
        const values = closes ?? row.values.map(v => v.price);
        const price = values.at(-1)!;
        const change = (price / values[0]! - 1) * 100;
        const minutes = closes ? 60 : row.minutes;
        const from = Math.min(...values), span = Math.max(...values) - from;
        const points = closes?.map((price, i) => `${i * 2},${span ? (32 - (price - from) / span * 28).toFixed(1) : 18}`).join(" ");
        const at = history ? history.start + 60 * 60_000 : row.observed;
        const observed = new Date(at).toISOString();
        return <a key={row.id} data-slot={offset === 0 ? "center" : offset === -1 ? "left" : "right"} href={`/app?perp=${row.ticker}#perps`} data-move={change < 0 ? "down" : change > 0 ? "up" : "flat"}
          title={`Hyperliquid · ${closes ? "1-minute closes" : "Mark price"} · ${utc(observed)}`}>
          <div className="flight-quote">
            <CryptoMark ticker={row.ticker} />
            <strong>{coinNames[row.ticker] ?? row.ticker}</strong>
            <small>{row.ticker}</small>
            <ArrowUpRight size={18} aria-hidden="true" />
          </div>
          <div className="flight-amount">
            <b>{price.toLocaleString("en-US", { style: "currency", currency: "USD", maximumFractionDigits: price < 100 ? 3 : 2 })}</b>
            <span>{change > 0 ? "+" : ""}{change.toFixed(Math.abs(change) < .01 && change ? 3 : 2)}%</span>
            <small>{minutes === 60 ? "1h" : `${minutes}m`}</small>
          </div>
          {points && <svg viewBox="-2 0 124 39" preserveAspectRatio="none" className="flight-chart" aria-hidden="true">
            <defs><linearGradient id={`fill-${row.ticker}`} x1="0" x2="0" y1="0" y2="1">
              <stop stopColor="currentColor" stopOpacity=".17" /><stop offset="1" stopColor="currentColor" stopOpacity="0" />
            </linearGradient></defs>
            <polygon points={`0,36 ${points} 120,36`} fill={`url(#fill-${row.ticker})`}/>
            <polyline points={points} fill="none" stroke="currentColor" strokeWidth="2" strokeLinejoin="round" strokeLinecap="round" vectorEffect="non-scaling-stroke" />
          </svg>}
          <time className="sr-only" dateTime={observed}>{utc(observed)}</time>
        </a>;
      })}
    </div>
    <div className="flight-stepper">
      {count > 1 && <button aria-label="Previous asset" type="button" onClick={() => select(-1)}><ChevronLeft size={17} /></button>}
      <span aria-live="polite"><b>{current.ticker}</b> · Hyperliquid perp · {utc(new Date(current.minuteCloses ? current.minuteCloses.start + 3_600_000 : current.observed).toISOString())}</span>
      {count > 1 && <button aria-label="Next asset" type="button" onClick={() => select(1)}><ChevronRight size={17} /></button>}
    </div>
  </nav>;
}

function SignalPreview({ story, market, now }: { story: OpeningCandidate; market?: OpeningCandidate; now: number }) {
  const report = story.evidence[0]!;
  const pairing = storyPairing(story, now);
  const priceWatch = storyPriceWatch(story, now);
  const label = pairing ? "Early signal" : priceWatch ? "Price watch" : storyCue(story);
  return <article className="flight-signal">
    <div className="flight-signal-head">
      <SignalMark ticker={story.subject} crypto={story.kind === "crypto"}/>
      <div className="flight-identity">
        <strong>{story.subject}</strong>
        <span>{story.subjectName && story.subjectName !== story.subject ? story.subjectName : story.categoryLabel}</span>
      </div>
      <span data-active={!!pairing || isDeveloping(story)}>{label}</span>
      <ShareDiscovery signal={story} compact />
    </div>
    <h3><a href={story.href}>{report.title}</a></h3>
    <div className="flight-byline">
      <a href={report.url} target="_blank" rel="noopener noreferrer">{report.source} <ArrowUpRight size={13} aria-hidden="true" /></a>
      <time dateTime={report.published_at}>{new Date(report.published_at).toLocaleDateString("en-US", { month: "short", day: "numeric", timeZone: "UTC" })} · {utc(report.published_at)}</time>
    </div>
    {pairing ? <p>{pairing.minute?.description ?? `Price and sampled odds on ${pairing.venue} stayed in a narrow range through ${pairing.time} UTC.`}</p>
      : priceWatch ? <p>{priceWatch.description}</p>
      : market ? <a className="flight-related" href={market.href}>
        <small>Related market · {market.categoryLabel}</small>
        {market.title} <ArrowUpRight size={14} aria-hidden="true" />
        <small>{market.marketCaption} · {market.marketValue}{market.observedAt && ` · ${utc(market.observedAt)}`}</small>
      </a> : null}
    <div className="flight-signal-actions">
      {report.scores && <span>Relevance <b>{Math.round(report.scores.relevance * 100)}/100</b></span>}
      <a className="flight-text" href={story.href}>View signal <ArrowUpRight size={15} aria-hidden="true" /></a>
    </div>
  </article>;
}

function MarketStory({ market }: { market: OpeningCandidate }) {
  const report = market.evidence[0]!;
  return <article className="story-card">
    <div className="story-question">
      <div className="story-top"><span className="story-label">Market question</span><ShareDiscovery signal={market} compact /></div>
      <h3><a href={market.href}>{market.title}</a></h3>
      <div className="story-values">
        <div><small>{market.subject} price</small><strong>{market.marketValue}</strong></div>
        <div><small>24h change</small><strong data-direction={market.changeDirection}>{market.change ?? "—"}</strong></div>
      </div>
    </div>
    <div className="story-report">
      <div className="story-label"><Newspaper size={16} aria-hidden="true" />Related reporting</div>
      <a className="story-link" href={report.url} target="_blank" rel="noopener noreferrer">{report.title} <ArrowUpRight size={17} aria-hidden="true" /></a>
      <div className="story-byline">{report.source} · <time dateTime={report.published_at}>{new Date(report.published_at).toLocaleDateString("en-US", { month: "short", day: "numeric", timeZone: "UTC" })} · {utc(report.published_at)}</time></div>
      <p>Related by topic. Choose “Check market fit” in the app to see if this story affects the outcome.</p>
      <a className="flight-text" href={market.href}>Review this market <ArrowUpRight size={16} aria-hidden="true" /></a>
    </div>
    {market.resolution?.rules && <details className="story-rules">
      <summary>What settles this market?</summary>
      <p>{market.resolution.rules}{market.resolution.truncated && "…"}</p>
      {market.resolution.truncated && <a className="flight-text" href={market.href}>Continue to contract <ArrowUpRight size={16} aria-hidden="true" /></a>}
    </details>}
  </article>;
}

export default function HomeSignals() {
  const [revision, setRevision] = useState(0);
  const [tab, setTab] = useState<typeof tabs[number]>("Top stories");
  const [selected, setSelected] = useState("");
  const { sources, loading, now, setNow } = useOpeningSnapshot(revision);
  const feed = useMemo(() => sources && buildOpeningFeed(sources.attention, sources.markets, now), [sources, now]);
  const board = useMemo(() => sources && venueSnapshot(sources.markets), [sources]);
  const markets = useMemo(() => distinctMarkets(feed?.allCandidates ?? []), [feed]);
  const positions = useMemo(() => {
    const { positions } = derivatives(board?.hyperliquid, now);
    const order = ["BTC", "SOL", "HYPE", "ETH"];
    return positions.sort((a, b) => order.indexOf(a.ticker) - order.indexOf(b.ticker));
  }, [board, now]);
  const { stories, links } = useMemo(() => storyIndex(feed?.allCandidates ?? [], now), [feed, now]);
  const preview = stories.filter(row => row.kind === "crypto" || row.kind === "stock").slice(0, 3);
  const index = Math.max(0, markets.findIndex(m => m.id === selected));
  const current = markets[index];
  const news = newsCoverage(sources?.attention, now);
  const newsStatus = news.current && feed?.generatedAt ? `As of ${utc(feed.generatedAt)}` : news.label;
  const oddsStatus = current?.observedAt ? `Odds · ${utc(current.observedAt)}` : "No matched reports";
  const refresh = () => setRevision(n => n + 1);
  const move = (offset: number) => setSelected(markets[(index + offset + markets.length) % markets.length]!.id);

  useEffect(() => {
    const attentionExpiry = Date.parse(sources?.attention?.valid_until ?? "");
    const venueExpiry = Date.parse(board?.hyperliquid?.valid_until ?? "");
    const deadline = Math.min(...[Date.parse(feed?.validUntil ?? ""), attentionExpiry, venueExpiry,
      ...positions.map(position => position.observed + 12 * 60_000)].filter(at => at > now));
    if (!Number.isFinite(deadline)) return;
    const expire = () => { if (Date.now() >= deadline) setNow(Date.now()); };
    const timer = window.setTimeout(expire, Math.max(0, Math.min(2_147_483_647, deadline - Date.now())));
    document.addEventListener("visibilitychange", expire);
    return () => { clearTimeout(timer); document.removeEventListener("visibilitychange", expire); };
  }, [feed, sources, board, positions, now, setNow]);

  useEffect(() => {
    function restore() {
      const hash = window.location.hash;
      if (["#hyperliquid", "#polymarket", "#signals"].includes(hash)) setTab("Compare venues");
      else if (["#stock-attention", "#crypto-attention", "#asset-attention"].includes(hash)) setTab("Stocks & crypto");
      else return;
      document.getElementById("openings")?.scrollIntoView();
    }
    restore();
    window.addEventListener("hashchange", restore);
    return () => window.removeEventListener("hashchange", restore);
  }, []);

  return <>
    <PriceStrip positions={positions} loading={loading} />
    <section className="flight-width flight-feed" id="openings" aria-labelledby="feed-title">
      <div className="flight-feed-head">
        <h2 id="feed-title">Market feed</h2>
        <div className="flight-switch" role="group" aria-label="Select feed">
          {tabs.map((name, i) => <button key={name} type="button" aria-label={name} aria-pressed={tab === name} onClick={() => setTab(name)}>
            <span className="flight-wide-tab">{name}</span><span className="flight-compact-tab">{shortLabels[i]}</span>
          </button>)}
        </div>
        {(tab === "Top stories" || tab === "Polymarket") && <div className="flight-feed-tools">
          <span role="status" data-current={!loading && (tab === "Top stories" ? news.current : !!current?.observedAt)}>{loading ? "Updating…" : tab === "Top stories" ? newsStatus : oddsStatus}</span>
          <button type="button" onClick={refresh} disabled={loading} aria-label="Refresh market feed"><RefreshCw size={15} /></button>
          {tab === "Polymarket" && markets.length > 1 && <>
            <button type="button" aria-label="Previous story" onClick={() => move(-1)}><ChevronLeft size={17} /></button>
            <button type="button" aria-label="Next story" onClick={() => move(1)}><ChevronRight size={17} /></button>
          </>}
        </div>}
      </div>
      {tab === "Top stories" ? <>
        {preview.length ? <>
          <div className="flight-cards">{preview.map(story =>
            <SignalPreview key={story.id} story={story} market={links.get(story.id)?.[0]} now={now} />
          )}</div>
          <div className="story-meta"><span>{news.summary} · Scored by TypeSafe AI</span>
            <a href="/app">All signals <ArrowUpRight size={16} aria-hidden="true" /></a></div>
        </> : <div className="story-empty" role="status">
          {loading ? "Matching reports to markets…" : <>
            <p>{news.current ? "No current reports passed the signal checks." : "The latest news snapshot is unavailable."}</p>
            {news.current && <p>{news.summary}</p>}
            <button type="button" className="flight-text" onClick={() => setTab("Compare venues")}>See market quotes <ArrowUpRight size={16} aria-hidden="true" /></button>
          </>}
        </div>}
      </> : tab === "Polymarket" ? <>
        <div className="story-current" aria-live="polite" aria-busy={loading}>
          {current ? <MarketStory key={current.id} market={current} /> : <div className="story-empty">
            {loading ? "Matching reports to markets…" : <>
              <p>{!feed?.marketsAvailable ? "Polymarket quotes are unavailable right now." : !news.current ? "News coverage is unavailable for this snapshot." : "No current headlines match the available markets."}</p>
              {news.current && <p>{news.summary}</p>}
              <a className="flight-text" href="/app/markets?venue=polymarket">Explore markets <ArrowUpRight size={16} /></a>
            </>}
          </div>}
        </div>
        {current && <div className="story-meta">
          <span>{index + 1} / {markets.length} · {news.summary} · Prices from Polymarket</span>
          <a href="/app/markets?venue=polymarket">All Polymarket questions <ArrowUpRight size={15} aria-hidden="true" /></a>
        </div>}
      </> : tab === "Compare venues" ?
        <MarketBoard snapshot={board} loading={loading} onRefresh={refresh} /> :
        <div id="asset-attention" className="home-attention-panels">
          {(["equity", "crypto"] as const).map(asset => <HomeAssetAttentionPanel key={asset} asset={asset} data={sources?.attention ?? null} now={now} loading={loading} onRefresh={refresh} />)}
        </div>}
    </section>
  </>;
}
