"use client";

import { useEffect, useMemo, useState } from "react";
import { ArrowUpRight, ChevronLeft, ChevronRight, RefreshCw, Newspaper } from "lucide-react";
import { buildOpeningFeed, type OpeningCandidate } from "@/lib/prediction-openings";
import { HomeAssetAttentionPanel } from "./home-asset-attention";
import { MarketBoard, venueSnapshot } from "./home-polymarket-feed";
import { useOpeningSnapshot } from "./use-opening-snapshot";
import ShareDiscovery from "./share-discovery";

const tabs = ["Polymarket", "Compare venues", "Stocks & crypto"] as const;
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
  const [tab, setTab] = useState<typeof tabs[number]>("Polymarket");
  const [selected, setSelected] = useState("");
  const { sources, loading, now, setNow } = useOpeningSnapshot(revision);
  const feed = useMemo(() => sources && buildOpeningFeed(sources.attention, sources.markets, now), [sources, now]);
  const board = useMemo(() => sources && venueSnapshot(sources.markets), [sources]);
  const markets = useMemo(() => distinctMarkets(feed?.allCandidates ?? []), [feed]);
  const index = Math.max(0, markets.findIndex(m => m.id === selected));
  const current = markets[index];
  const refresh = () => setRevision(n => n + 1);
  const move = (offset: number) => setSelected(markets[(index + offset + markets.length) % markets.length]!.id);

  useEffect(() => {
    const attentionExpiry = Date.parse(sources?.attention?.valid_until ?? "");
    const deadline = Math.min(Date.parse(feed?.validUntil ?? "") || Infinity,
      attentionExpiry > now ? attentionExpiry : Infinity);
    if (!Number.isFinite(deadline)) return;
    const expire = () => { if (Date.now() >= deadline) setNow(Date.now()); };
    const timer = window.setTimeout(expire, Math.max(0, deadline - Date.now()));
    document.addEventListener("visibilitychange", expire);
    return () => { clearTimeout(timer); document.removeEventListener("visibilitychange", expire); };
  }, [feed, sources, now, setNow]);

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

  return <section className="flight-width flight-feed" id="openings" aria-labelledby="feed-title">
    <div className="flight-feed-head">
      <h2 id="feed-title">Market feed</h2>
      <div className="flight-switch" role="group" aria-label="Select feed">
        {tabs.map(name => <button key={name} type="button" aria-pressed={tab === name} onClick={() => setTab(name)}>{name}</button>)}
      </div>
      {tab === "Polymarket" && <div className="flight-feed-tools">
        <span role="status">{loading ? "Updating…" : current?.observedAt ? `Odds · ${utc(current.observedAt)}` : "No matched reports"}</span>
        <button type="button" onClick={refresh} disabled={loading} aria-label="Refresh market feed"><RefreshCw size={15} /></button>
        {markets.length > 1 && <>
          <button type="button" aria-label="Previous story" onClick={() => move(-1)}><ChevronLeft size={17} /></button>
          <button type="button" aria-label="Next story" onClick={() => move(1)}><ChevronRight size={17} /></button>
        </>}
      </div>}
    </div>
    {tab === "Polymarket" ? <>
      <div className="story-current" aria-live="polite" aria-busy={loading}>
        {current ? <MarketStory key={current.id} market={current} /> : <div className="story-empty">
          {loading ? "Matching reports to markets…" : <>
            <p>{!feed?.marketsAvailable ? "Polymarket quotes are unavailable right now." : !feed.attentionAvailable ? "News coverage is unavailable for this snapshot." : "No current headlines match the available markets."}</p>
            <a className="flight-text" href="/app/markets?venue=polymarket">Explore markets <ArrowUpRight size={16} /></a>
          </>}
        </div>}
      </div>
      {current && <div className="story-meta">
        <span>{index + 1} / {markets.length} · Partial coverage · Prices from Polymarket</span>
        <a href="/app/markets?venue=polymarket">All Polymarket questions <ArrowUpRight size={15} aria-hidden="true" /></a>
      </div>}
    </> : tab === "Compare venues" ?
      <MarketBoard snapshot={board} loading={loading} onRefresh={refresh} /> :
      <div id="asset-attention" className="home-attention-panels">
        {(["equity", "crypto"] as const).map(asset => <HomeAssetAttentionPanel key={asset} asset={asset} data={sources?.attention ?? null} now={now} loading={loading} onRefresh={refresh} />)}
      </div>}
  </section>;
}
