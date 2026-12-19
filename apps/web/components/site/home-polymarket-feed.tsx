"use client";

import { useEffect, useState } from "react";
import { ArrowUpRight, RefreshCw } from "lucide-react";
import { POLYMARKET_SNAPSHOT_MS, homePolymarketMarkets, marketChange, marketVolume, type HomeMarket } from "@/lib/home-polymarket";
import { predictionMarketHref } from "@/lib/prediction-evidence";
import { hyperliquidAt, hyperliquidWorkspaceHref, marketUrlSearch, parseHyperliquidSnapshot, polymarketSelectionKey } from "@/lib/market-workspace";
import type { HyperliquidWorkspaceContract, HyperliquidWorkspaceSnapshot } from "@rarebird/api";
import "./home-polymarket-feed.css";

export type VenueSnapshot<T extends HomeMarket = HomeMarket> = { markets: T[]; loadedAt: number; hyperliquid: HyperliquidWorkspaceSnapshot | null; polyFailed: boolean };

export function venueSnapshot<T extends HomeMarket>(body: { markets?: T[]; generated_at?: string; polymarket?: { status?: string; generated_at?: string } } | null): VenueSnapshot<T> | null {
  const hyperliquid = parseHyperliquidSnapshot(body);
  const markets = Array.isArray(body?.markets) && body.polymarket?.status !== "unavailable" ? body.markets : null;
  if (!markets && !hyperliquid) return null;
  const now = Date.now();
  const generated = Date.parse(body?.polymarket?.generated_at ?? body?.generated_at ?? "");
  return { markets: markets?.slice(0, 200) ?? [], hyperliquid, polyFailed: !markets,
    loadedAt: Number.isFinite(generated) ? Math.min(generated, now) : now };
}

const utc = (value: string) => new Date(value).toLocaleString("en-US", {
  month: "short", day: "numeric", hour: "2-digit", minute: "2-digit", hourCycle: "h23", timeZone: "UTC",
}) + " UTC";
const cents = (price: number) => Number.isFinite(price) && price >= 0 && price <= 100 ? Number(price.toFixed(2)) + "¢" : "—";

function PolymarketCards({ markets, workspace }: { markets: HomeMarket[]; workspace: boolean }) {
  return <ol className="pm-home-grid" aria-label="Polymarket markets, ordered by 24-hour volume">{markets.map(market => {
        const outcome = market.outcomes[0], price = outcome.price * 100;
        const change = market.price_change_1d;
        const href = workspace ? "/app/markets?" + marketUrlSearch({ venue: "polymarket", contract: polymarketSelectionKey(market.id), side: 0, q: "" }) + "#market-research"
          : predictionMarketHref(market)!;
        return <li key={market.id}><a className="pm-market-card" href={href} target={workspace ? undefined : "_blank"} rel="noopener noreferrer"
          aria-label={`${market.question} — ${workspace ? "Open contract" : "Open on Polymarket"}`}>
          <h3>{market.question}</h3>
          <div className="pm-market-price"><span className="pm-outcome-name">{outcome.name}</span><strong>{Number(price.toFixed(2))}<span>%</span></strong></div>
          <div className="pm-market-metrics"><span><small>24h change</small><b className={change != null && Math.abs(change) <= 1 ? change > 0 ? "gain" : change < 0 ? "loss" : "" : ""}>{marketChange(change)}</b></span><span><small>24h volume</small><b>{marketVolume(market.volume_24h)}</b></span></div>
          <div className="pm-market-bottom"><span>{market.end_date ? `Closes ${new Date(market.end_date).toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric", timeZone: "UTC" })} · UTC` : "Close time not supplied"}</span><span>{workspace ? "Open contract" : "Polymarket"} <ArrowUpRight size={11} aria-hidden="true" /></span></div>
        </a></li>;
  })}</ol>;
}

function OutcomeCard({ contract }: { contract: HyperliquidWorkspaceContract }) {
  const quote = contract.quote;
  return <li><a className="pm-market-card hip-contract" href={hyperliquidWorkspaceHref(contract)}>
    <h3>{contract.question}</h3>
    <div className="pm-market-price"><span className="pm-outcome-name">Yes midpoint</span>
      <strong>{quote ? cents(quote.midpoint_cents) : "—"}</strong>
    </div>
    <div className="pm-market-metrics">
      {quote ? <><span><small>Bid</small><b>{cents(quote.best_bid_cents)}</b></span>
        <span><small>Ask</small><b>{cents(quote.best_ask_cents)}</b></span></> : <span>Quote unavailable</span>}
    </div>
    <div className="pm-market-bottom">
      <time dateTime={contract.expiry}>Expires {utc(contract.expiry)}</time>
      <span>Open contract <ArrowUpRight size={12} aria-hidden="true" /></span>
    </div>
  </a></li>;
}

export default function HomeMarketFeed() {
  const [snapshot, setSnapshot] = useState<VenueSnapshot | null>(null);
  const [loading, setLoading] = useState(true);
  const [revision, setRevision] = useState(0);
  useEffect(() => {
    const controller = new AbortController();
    let alive = true;
    setLoading(true);
    const timeout = window.setTimeout(() => controller.abort(), 18000);
    void (async () => {
      try {
        const response = await fetch("/api/markets?include=hyperliquid&view=home", { signal: controller.signal });
        if (!response.ok) throw new Error("unavailable");
        const next = venueSnapshot(await response.json());
        if (alive) setSnapshot(next);
      } catch { if (alive) setSnapshot(null); }
      finally { window.clearTimeout(timeout); if (alive) setLoading(false); }
    })();
    return () => { alive = false; controller.abort(); window.clearTimeout(timeout); };
  }, [revision]);
  return <MarketBoard snapshot={snapshot} loading={loading} onRefresh={() => setRevision(value => value + 1)} />;
}

// App pages pass the same snapshot used for research and openings. This component never fetches.
export function MarketBoard({ snapshot, loading, onRefresh, workspace = false, terminal = false, perpLinks }: {
  snapshot: VenueSnapshot | null; loading: boolean; onRefresh: () => void; workspace?: boolean; terminal?: boolean;
  perpLinks?: (rows: HyperliquidWorkspaceSnapshot["perps"]) => React.ReactNode;
}) {
  const [, updateClock] = useState(0);
  const failed = !snapshot || snapshot.polyFailed;
  const now = Date.now();
  const staleAt = snapshot ? snapshot.loadedAt + POLYMARKET_SNAPSHOT_MS : Infinity;
  const stale = now >= staleAt;
  const markets = snapshot ? homePolymarketMarkets(snapshot.markets, now) : [];
  const hyper = hyperliquidAt(snapshot?.hyperliquid ?? null, now);
  const contracts = hyper?.contracts.filter(row => /^hyperliquid:\d+:0$/.test(row.id) && row.side_index === 0
    && row.side_label === "Yes" && row.question.trim() && Date.parse(row.observed_at) <= now
    && (!row.quote || Date.parse(row.book_observed_at) <= now)) ?? [];
  const perps = hyper?.perps.filter(row => row?.venue === "hyperliquid" && typeof row.ticker === "string"
    && Date.parse(row.observed_at) <= now && Number.isFinite(row.mark_price) && row.mark_price > 0) ?? [];

  // Re-render at the next actual deadline, without rereading either venue.
  const deadline = Math.min(stale ? Infinity : staleAt, hyper ? Date.parse(hyper.valid_until) : Infinity,
    ...contracts.map(row => Math.min(Date.parse(row.valid_until), Date.parse(row.expiry))),
    ...markets.map(row => row.end_date ? Date.parse(row.end_date) : Infinity));
  useEffect(() => {
    if (!Number.isFinite(deadline)) return;
    const expire = () => updateClock(value => value + 1);
    const remaining = deadline - Date.now();
    const timer = remaining < 2_147_483_647 ? window.setTimeout(expire, Math.max(0, remaining)) : undefined;
    const check = () => { if (!document.hidden && Date.now() >= deadline) expire(); };
    document.addEventListener("visibilitychange", check);
    return () => { window.clearTimeout(timer); document.removeEventListener("visibilitychange", check); };
  }, [deadline]);

  const status = loading ? "Reading Polymarket…" : failed ? "Feed unavailable" : stale ? "Snapshot may be out of date" : "Snapshot loaded";
  const hlStatus = loading ? "Reading Hyperliquid…" : !hyper ? "Snapshot unavailable" : hyper.status === "partial" ? "Partial coverage" : "Snapshot";
  const initial = loading && !snapshot;
  return <section id="signals" tabIndex={workspace ? -1 : undefined} className={workspace ? "pm-home pm-workspace" : "flight-width pm-home"} aria-labelledby="signals-title" aria-busy={loading} data-state={loading ? "loading" : failed ? "error" : stale ? "stale" : "ready"}>
    {terminal ? <>
      <h2 className="desk-sr" id="signals-title">Questions worth watching.</h2>
      {perps.length > 0 && perpLinks?.(perps)}
    </> : <header className="pm-home-heading" data-reveal={workspace ? undefined : true}>
      <div><div className="flight-kicker">Prediction markets</div><h2 id="signals-title">Questions <span>worth watching.</span></h2>
        <p>Polymarket’s most traded questions and Hyperliquid’s HIP-4 contracts. Each settles under its own rules.</p></div>
      <div className="venue-actions">
      <button type="button" disabled={loading} onClick={onRefresh} aria-label="Refresh both market feeds">
        <RefreshCw size={15} aria-hidden="true" />Refresh feeds
      </button>
      </div>
    </header>}
    <div className="venue-pair">
      <section id="polymarket" aria-labelledby="poly-heading">
        <div className="venue-heading">
          <h3 id="poly-heading"><a href="/app/markets?venue=polymarket">Polymarket <ArrowUpRight aria-hidden="true" size={18}/></a></h3>
          <span className="pm-home-status" role="status">{status}{snapshot && !failed && !loading && <> · <time dateTime={new Date(snapshot.loadedAt).toISOString()}>{new Date(snapshot.loadedAt).toISOString().slice(11, 16)} UTC</time></>}</span>
        </div>
        {initial ? <Skeleton /> : markets.length ? <PolymarketCards workspace={workspace} markets={markets.slice(0, 2)} />
          : <div className="pm-home-empty"><h3>{failed ? "The feed is taking a break." : "No open markets in this snapshot."}</h3>
            <p>{failed ? "We couldn’t load Polymarket. Refresh to try again — no sample odds are shown." : "No markets in the loaded snapshot meet the display criteria. This is not a full-market search."}</p>
            <a href="https://polymarket.com" target="_blank" rel="noopener noreferrer">Open Polymarket <ArrowUpRight size={14} aria-hidden="true" /></a></div>}
      </section>
      <section id="hyperliquid" aria-labelledby="hyper-heading">
        <div className="venue-heading">
          <h3 id="hyper-heading"><a href="/app/markets?venue=hyperliquid">Hyperliquid <ArrowUpRight aria-hidden="true" size={18}/></a></h3>
          <span className="pm-home-status" role="status">{hlStatus}{hyper && !loading && <> · <time dateTime={hyper.generated_at}>{new Date(hyper.generated_at).toISOString().slice(11, 16)} UTC</time></>}</span>
        </div>
        {initial ? <Skeleton /> : contracts.length
          ? <ol className="pm-home-grid" aria-label="Hyperliquid HIP-4 contracts">{contracts.map(contract => <OutcomeCard key={contract.id} contract={contract} />)}</ol>
          : <div className="pm-home-empty"><h3>No current HIP-4 contracts</h3>
            <p>{perps.length ? "Perpetual prices are available separately." : "Refresh the feeds to check for a new snapshot."}</p>
            <a href="/app/markets?venue=hyperliquid">Open Hyperliquid markets <ArrowUpRight size={14} aria-hidden="true" /></a></div>}
      </section>
    </div>
    {!terminal && <>{perps.length > 0 && <section className="perp-strip" aria-label="Hyperliquid perpetual futures">
      <h3>Hyperliquid <span>perpetuals</span></h3>
      <ul>{perps.map(row => <li key={row.beat_id}>
        <div><b>{row.ticker}</b><span>Mark price</span></div>
        <strong>{row.mark_price.toLocaleString("en-US", { style: "currency", currency: "USD", maximumSignificantDigits: 7 })}</strong>
        <span>Hourly funding <b>{Number.isFinite(row.funding_rate) ? (row.funding_rate * 100).toFixed(4) + "%" : "—"}</b></span>
      </li>)}</ul>
    </section>}
    {markets.length > 2 && <details className="venue-more"><summary>More Polymarket questions ({markets.length - 2})</summary>
      <PolymarketCards workspace={workspace} markets={markets.slice(2)} /></details>}
    <footer className="pm-home-footnote"><span>Polymarket · First outcome by 24h volume · Changes in percentage points</span>
      <span>Hyperliquid · Yes midpoint in cents · Limited coverage</span></footer>
    <p className="venue-note">Polymarket uses a shared 5-minute cache. Hyperliquid prices are saved snapshots. Refresh to check for updates.</p></>}
  </section>;
}

function Skeleton() {
  return <div className="pm-home-grid" aria-hidden="true">{[0, 1].map(i => <div className="pm-market-skeleton" key={i}><span /><span /><span /><span /></div>)}</div>;
}
