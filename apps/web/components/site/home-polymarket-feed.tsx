"use client";

import { useEffect, useState } from "react";
import { ArrowUpRight, RefreshCw } from "lucide-react";
import { homePolymarketMarkets, marketChange, marketVolume, type HomeMarket } from "@/lib/home-polymarket";
import { predictionMarketHref } from "@/lib/prediction-evidence";
import "./home-polymarket-feed.css";

type Snapshot = { markets: HomeMarket[]; loadedAt: number };

export default function HomePolymarketFeed() {
  const [snapshot, setSnapshot] = useState<Snapshot | null>(null);
  const [loading, setLoading] = useState(true);
  const [failed, setFailed] = useState(false);
  const [stale, setStale] = useState(false);
  const [revision, setRevision] = useState(0);
  useEffect(() => {
    const controller = new AbortController();
    let alive = true;
    setLoading(true); setFailed(false);
    const timeout = window.setTimeout(() => controller.abort(), 18000);
    void (async () => {
      try {
        const response = await fetch("/api/markets", { signal: controller.signal });
        if (!response.ok) throw new Error("unavailable");
        const body = await response.json();
        if (!Array.isArray(body.markets)) throw new Error("invalid_snapshot");
        if (alive) { setSnapshot({ markets: body.markets.slice(0, 200), loadedAt: Date.now() }); setStale(false); }
      } catch { if (alive) { setFailed(true); setSnapshot(null); } }
      finally { window.clearTimeout(timeout); if (alive) setLoading(false); }
    })();
    return () => { alive = false; controller.abort(); window.clearTimeout(timeout); };
  }, [revision]);
  // Local expiry notice only: this timer never fetches or polls a provider.
  useEffect(() => {
    if (!snapshot) return;
    const timeout = window.setTimeout(() => setStale(true), Math.max(0, snapshot.loadedAt + 300000 - Date.now()));
    return () => window.clearTimeout(timeout);
  }, [snapshot]);

  const markets = snapshot ? homePolymarketMarkets(snapshot.markets, Date.now()) : [];
  const status = loading ? "Reading Polymarket…" : failed ? "Feed unavailable" : stale ? "Snapshot may be out of date" : "Snapshot loaded";
  return <section id="signals" className="flight-width pm-home" aria-labelledby="signals-title" aria-busy={loading} data-state={loading ? "loading" : failed ? "error" : stale ? "stale" : "ready"}>
    <header className="pm-home-heading">
      <div><div className="flight-kicker">Polymarket feed</div><h2 id="signals-title">Questions worth watching.</h2><p>Open a question on Polymarket to check the latest price and settlement rules.</p></div>
      <a href="/app/markets">Explore markets <ArrowUpRight size={16} aria-hidden="true" /></a>
    </header>
    <div className="pm-home-toolbar">
      <span className="pm-home-source"><span className="pm-source-mark" aria-hidden="true">P</span>Polymarket <span className="pm-home-separator">/</span> Public feed</span>
      <span className="pm-home-status" role="status"><i aria-hidden="true" />{status}{snapshot && !loading && <> · <time dateTime={new Date(snapshot.loadedAt).toISOString()}>{new Date(snapshot.loadedAt).toISOString().slice(11, 16)} UTC</time></>}</span>
      <button type="button" disabled={loading} onClick={() => setRevision(value => value + 1)} aria-label="Refresh Polymarket feed"><RefreshCw size={13} aria-hidden="true" />Refresh</button>
    </div>
    {loading && !snapshot ? <div className="pm-home-grid" aria-hidden="true">{Array.from({ length: 8 }, (_, i) => <div className="pm-market-skeleton" key={i}><span /><span /><span /><span /></div>)}</div>
      : markets.length ? <ol className="pm-home-grid" aria-label="Polymarket markets, ordered by 24-hour volume">{markets.map((market, index) => {
        const outcome = market.outcomes[0], price = outcome.price * 100;
        const change = market.price_change_1d;
        return <li key={market.id}><a className="pm-market-card" href={predictionMarketHref(market)!} target="_blank" rel="noopener noreferrer" aria-label={`${market.question} — Open on Polymarket`}>
          <div className="pm-market-top"><span>MARKET {String(index + 1).padStart(2, "0")}</span><ArrowUpRight size={17} aria-hidden="true" /></div>
          <h3>{market.question}</h3>
          <div className="pm-market-price"><div><span className="pm-outcome-name">{outcome.name} <small>· outcome price</small></span><strong>{Number(price.toFixed(1))}<span>%</span></strong></div>
            <svg viewBox="0 0 48 48" className="pm-price-ring" aria-hidden="true"><circle cx="24" cy="24" r="19" /><circle cx="24" cy="24" r="19" pathLength="100" strokeDasharray={`${price} 100`} /></svg>
          </div>
          <div className="pm-market-metrics"><span><small>24h change</small><b className={change != null && Math.abs(change) <= 1 ? change > 0 ? "gain" : change < 0 ? "loss" : "" : ""}>{marketChange(change)}</b></span><span><small>24h volume</small><b>{marketVolume(market.volume_24h)}</b></span></div>
          <div className="pm-market-bottom"><span>{market.end_date ? `Closes ${new Date(market.end_date).toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric", timeZone: "UTC" })} · UTC` : "Close time not supplied"}</span><span>Polymarket <ArrowUpRight size={11} aria-hidden="true" /></span></div>
        </a></li>;
      })}</ol> : <div className="pm-home-empty"><span className="pm-source-mark" aria-hidden="true">P</span><h3>{failed ? "The feed is taking a break." : "No open markets in this snapshot."}</h3><p>{failed ? "We couldn’t load Polymarket. Refresh to try again — no sample odds are shown." : "No markets in the loaded snapshot meet the display criteria. This is not a full-market search."}</p><a href="https://polymarket.com" target="_blank" rel="noopener noreferrer">Open Polymarket <ArrowUpRight size={14} aria-hidden="true" /></a></div>}
    <footer className="pm-home-footnote"><span>Ordered by 24h volume · First-outcome prices · Changes in percentage points (pp)</span><span>Shared 5-minute cache, not streaming quotes. Prices can move before you act.</span></footer>
  </section>;
}
