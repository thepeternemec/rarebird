"use client";

import { useEffect, useMemo, useState } from "react";
import { ArrowUpRight, ChevronLeft, ChevronRight, RefreshCw, Newspaper } from "lucide-react";
import { buildOpeningFeed, type OpeningCandidate } from "@/lib/prediction-openings";
import { newsCoverage } from "@/lib/news-coverage";
import { HomeAssetAttentionPanel } from "./home-asset-attention";
import { MarketBoard, venueSnapshot } from "./home-polymarket-feed";
import { useOpeningSnapshot } from "./use-opening-snapshot";
import { isDeveloping, storyCue, storyIndex, storyPairing, storyPriceWatch } from "@/lib/signal-desk";
import MarketPicks from "./market-picks";
import { marketPicks } from "@/lib/market-picks";
import { POLYMARKET_SNAPSHOT_MS } from "@/lib/home-polymarket";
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
  const picks = useMemo(() => marketPicks(sources?.markets, feed?.allCandidates ?? [], now), [sources, feed, now]);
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
      board ? board.loadedAt + POLYMARKET_SNAPSHOT_MS : NaN,
      ...picks.map(pick => pick.pair?.deadline ?? Infinity),
      ...(board?.markets ?? []).map(m => Date.parse(m.end_date ?? ""))].filter(at => at > now));
    if (!Number.isFinite(deadline)) return;
    const expire = () => { if (Date.now() >= deadline) setNow(Date.now()); };
    const timer = window.setTimeout(expire, Math.max(0, Math.min(2_147_483_647, deadline - Date.now())));
    document.addEventListener("visibilitychange", expire);
    return () => { clearTimeout(timer); document.removeEventListener("visibilitychange", expire); };
  }, [feed, sources, board, picks, now, setNow]);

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
    <MarketPicks picks={picks} loading={loading} />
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
