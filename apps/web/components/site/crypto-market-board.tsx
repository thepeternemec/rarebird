"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { ArrowDown, ArrowDownUp, ArrowRight, ArrowUp, ArrowUpRight, RefreshCw, Search, Star } from "lucide-react";
import type { CryptoMarketRow, CryptoMarketsPayload, Sourced } from "@rarebird/contracts";
import { API_BASE } from "./content";
import { workspaceCoinHref } from "@/lib/workspace-links";
import { useWorkspaceWatchlist } from "@/lib/use-workspace-watchlist";
import { publicSnapshotUrl } from "@/lib/public-snapshot-url";
import { startVisiblePolling } from "@/lib/visible-polling";
import "./crypto-market-board.css";

type Markets = Sourced<CryptoMarketsPayload>;
type MarketState = { snapshot: Markets | null; loading: boolean; failed: boolean; now: number };
const refreshMs = 600_000;
const freshnessMs = 12 * 60_000;

export function useCryptoMarkets(enabled: boolean) {
  const [revision, setRevision] = useState(0);
  const [state, setState] = useState<MarketState>({ snapshot: null, loading: true, failed: false, now: 0 });
  useEffect(() => {
    if (!enabled) return;
    let stopped = false;
    const stop = startVisiblePolling(async (signal, initial) => {
      setState(previous => ({ ...previous, loading: true, now: Date.now() }));
      try {
        const response = await fetch(publicSnapshotUrl(API_BASE, "/v2/markets", initial && revision > 0), { signal, credentials: "omit" });
        if (!response.ok) throw new Error("Crypto prices unavailable");
        const snapshot: Markets = await response.json();
        if (!Array.isArray(snapshot.data?.assets)) throw new Error("Invalid market snapshot");
        if (!stopped) setState({ snapshot, loading: false, failed: false, now: Date.now() });
        // Follow the original basket expiry, including a nearly-expired CDN hit.
        return Date.parse(snapshot.fetched_at) + snapshot.ttl_seconds * 1000;
      } catch {
        if (!stopped) setState(previous => ({ ...previous, loading: false, failed: true, now: Date.now() }));
      }
    }, { intervalMs: refreshMs, timeoutMs: 20_000, intervalFromCompletion: true });
    const clock = window.setInterval(() => setState(previous => ({ ...previous, now: Date.now() })), 5000);
    return () => { stopped = true; stop(); window.clearInterval(clock); };
  }, [enabled, revision]);
  return { ...state, refresh: () => setRevision(previous => previous + 1) };
}

const money = new Intl.NumberFormat("en-US", { style: "currency", currency: "USD", maximumSignificantDigits: 7 });
const compact = new Intl.NumberFormat("en-US", { style: "currency", currency: "USD", notation: "compact", maximumFractionDigits: 2 });
const percent = new Intl.NumberFormat("en-US", { style: "percent", signDisplay: "exceptZero", minimumFractionDigits: 2, maximumFractionDigits: 2 });
const stamp = (value: string) => new Date(value).toLocaleString(undefined, { dateStyle: "medium", timeStyle: "short" });
const value = (number: number | null, formatter: Intl.NumberFormat) => number === null ? "—" : formatter.format(number);

export function cryptoQuoteState(coin: CryptoMarketRow | undefined, snapshot: Markets | null | undefined, now: number, failed = false): "unavailable" | "stale" | "fresh" {
  const age = now - Date.parse(coin?.observed_at ?? "");
  if (!coin || coin.price_usd === null || !Number.isFinite(coin.price_usd) || !Number.isFinite(age) || age < -60_000) return "unavailable";
  if (!snapshot) return "stale";
  const fetchedAge = now - Date.parse(coin.fetched_at ?? snapshot.fetched_at);
  return failed || snapshot.freshness.status !== "fresh" || age > freshnessMs || !Number.isFinite(fetchedAge)
    || fetchedAge < -60_000 || fetchedAge > snapshot.ttl_seconds * 1000 ? "stale" : "fresh";
}

function recent(coin: CryptoMarketRow, now: number) {
  const age = now - Date.parse(coin.observed_at ?? "");
  return age >= -60_000 && age <= freshnessMs;
}

export function cryptoCoverageLabel(snapshot: Markets): string {
  const coverage = snapshot.data.catalog_coverage;
  if (coverage) return `${coverage.quoted} of ${coverage.total} catalog assets priced · ${coverage.mapped} mapped · ${coverage.returned} returned · ${coverage.unmapped.length} unmapped · ${coverage.missing.length} missing · ${coverage.unavailable.length} unavailable`;
  return snapshot.data.coverage === "market_cap_ranked" ? `${snapshot.data.assets.length} coins in the market-cap rankings` : `Rankings unavailable · ${snapshot.data.assets.length} tracked coins`;
}

function CoinIcon({ coin }: { coin: CryptoMarketRow }) {
  return <span className="rb-coin-icon" aria-hidden="true">
    <span>{coin.symbol.slice(0, 2)}</span>
    {coin.icon_url && <img src={coin.icon_url} alt="" width={26} height={26} loading="lazy" decoding="async"
      onError={event => { event.currentTarget.hidden = true; }} />}
  </span>;
}

function WatchButton({ coin, saved, toggle }: { coin: CryptoMarketRow; saved: boolean; toggle: () => void }) {
  return <button type="button" className="rb-watch-button" onClick={toggle} aria-pressed={saved}
    aria-label={(saved ? "Remove " : "Save ") + coin.name + (saved ? " from watchlist" : " to watchlist")}
    title={saved ? "Remove from watchlist" : "Save to watchlist"}>
    <Star size={16} fill={saved ? "currentColor" : "none"} aria-hidden="true" />
  </button>;
}

function Change({ change }: { change: number | null }) {
  return <span className="rb-coin-change" data-sign={change === null || change === 0 ? "flat" : change < 0 ? "down" : "up"}>
    {change !== null && change > 0 && <ArrowUp size={12} aria-hidden="true" />}
    {change !== null && change < 0 && <ArrowDown size={12} aria-hidden="true" />}
    {value(change, percent)}
  </span>;
}

function Sparkline({ points, large = false, label = "7-day price history" }: { points: number[]; large?: boolean; label?: string }) {
  if (points.length < 2 || !points.every(Number.isFinite)) return <span className="rb-coin-no-chart">{large ? "7-day price history unavailable" : "—"}</span>;
  const width = large ? 560 : 104;
  const height = large ? 145 : 34;
  const low = Math.min(...points);
  const range = Math.max(...points) - low;
  const coordinates = points.map((point, i) => [
    2 + i * (width - 4) / (points.length - 1),
    range ? height - 3 - (point - low) / range * (height - 6) : height / 2,
  ].map(value => value.toFixed(1)).join(",")).join(" ");
  return <svg className={large ? "rb-coin-chart-large" : "rb-coin-chart"} viewBox={"0 0 " + width + " " + height}
    preserveAspectRatio="none" role="img" aria-label={label}>
    {large && <line x1="0" y1={height / 2} x2={width} y2={height / 2} stroke="currentColor" opacity=".15" />}
    <polyline fill="none" stroke="currentColor" strokeWidth={large ? 2 : 1.5} strokeLinecap="round" strokeLinejoin="round"
      vectorEffect="non-scaling-stroke" points={coordinates} />
  </svg>;
}

function MarketSource({ snapshot, now }: { snapshot: Markets; now: number }) {
  const old = snapshot.freshness.status !== "fresh" || now - Date.parse(snapshot.fetched_at) > snapshot.ttl_seconds * 1000;
  return <p className="rb-coin-source">
    <a href={snapshot.source_url} target="_blank" rel="noreferrer">Data provided by CoinGecko <ArrowUpRight size={12} aria-hidden="true" /></a>
    <span>{old ? "Snapshot may be stale" : "Fetched"} · <time dateTime={snapshot.fetched_at}>{stamp(snapshot.fetched_at)}</time></span>
  </p>;
}

const views = ["All coins", "Gainers", "Losers", "Watchlist"] as const;
type View = typeof views[number];
const columns = [
  { key: "rank", title: "#", priority: "rank" },
  { key: "price_usd", title: "Price", priority: "core" },
  { key: "change_1h", title: "1h", priority: "detail" },
  { key: "change_24h", title: "24h", priority: "core" },
  { key: "change_7d", title: "7d", priority: "detail" },
  { key: "market_cap_usd", title: "Market cap", priority: "detail" },
  { key: "volume_24h_usd", title: "Volume (24h)", priority: "detail" },
] as const;
type Column = typeof columns[number];
type Sort = { key: Column["key"]; ascending: boolean };
const defaultSort: Sort = { key: "rank", ascending: true };

function sortedCoins(assets: CryptoMarketRow[], sort: Sort) {
  return [...assets].sort((a, b) => {
    if (sort.key === "rank" && a.rank === null && b.rank === null) {
      return (b.market_cap_usd ?? -1) - (a.market_cap_usd ?? -1) || a.name.localeCompare(b.name);
    }
    const left = a[sort.key], right = b[sort.key];
    if (left === null) return right === null ? a.name.localeCompare(b.name) : 1;
    if (right === null) return -1;
    return (sort.ascending ? left - right : right - left) || a.name.localeCompare(b.name);
  });
}

export default function CryptoMarketBoard({ market }: { market: ReturnType<typeof useCryptoMarkets> }) {
  const { saved, toggle, notice } = useWorkspaceWatchlist("crypto");
  const [view, setView] = useState<View>("All coins");
  const [sort, setSort] = useState<Sort>(defaultSort);
  const [query, setQuery] = useState("");
  const [size, setSize] = useState(20);
  const assets = market.snapshot?.data.assets ?? [];
  const measured = assets.filter(coin => cryptoQuoteState(coin, market.snapshot, market.now, market.failed) === "fresh" && coin.change_24h !== null);
  const up = measured.filter(coin => coin.change_24h! > 0);
  const down = measured.filter(coin => coin.change_24h! < 0);
  const top = sortedCoins(up, { key: "change_24h", ascending: false })[0];
  const volume = assets.filter(coin => cryptoQuoteState(coin, market.snapshot, market.now, market.failed) === "fresh" && coin.volume_24h_usd !== null);
  const trackedVolume = volume.reduce((total, coin) => total + coin.volume_24h_usd!, 0);
  const scope = view === "Gainers" ? up : view === "Losers" ? down
    : view === "Watchlist" ? assets.filter(coin => saved.includes(coin.id)) : assets;
  const term = query.trim().toLowerCase();
  const found = scope.filter(coin => [coin.name, coin.symbol].some(label => label.toLowerCase().includes(term)));
  const rows = sortedCoins(found, sort);
  const unavailableSaved = view === "Watchlist" ? saved.length - scope.length : 0;

  function selectView(next: View) {
    setView(next);
    setSize(20);
    setSort(next === "Gainers" || next === "Losers" ? { key: "change_24h", ascending: next === "Losers" } : defaultSort);
  }

  function sortBy(key: Sort["key"]) {
    setSize(20);
    setSort(previous => ({ key, ascending: previous.key === key ? !previous.ascending : key === "rank" }));
  }

  function header(column: Column) {
    return <th key={column.key} scope="col" data-priority={column.priority}
      aria-sort={sort.key === column.key ? sort.ascending ? "ascending" : "descending" : undefined}>
      <button type="button" onClick={() => sortBy(column.key)} aria-label={column.key === "rank" ? "Sort by market cap rank" : "Sort by " + column.title}>
        {column.title} {sort.key === column.key
          ? sort.ascending ? <ArrowUp size={12} aria-hidden="true" /> : <ArrowDown size={12} aria-hidden="true" />
          : <ArrowDownUp size={11} aria-hidden="true" />}
      </button>
    </th>;
  }

  return <section className="rb-coin-board" aria-label="Cryptocurrency market rankings">
    {market.snapshot && <div className="rb-coin-overview">
      <article>
        <h2>24h market breadth</h2>
        <strong>{up.length} up <span>·</span> {down.length} down</strong>
        <p>{measured.length} of {assets.length} coins with current readings</p>
        {measured.length > 0 && <div className="rb-coin-breadth" aria-hidden="true">
          {up.length > 0 && <i style={{ flexGrow: up.length }} />}
          {measured.length - up.length - down.length > 0 && <i data-flat style={{ flexGrow: measured.length - up.length - down.length }} />}
          {down.length > 0 && <i data-down style={{ flexGrow: down.length }} />}
        </div>}
      </article>
      <article>
        <h2>Highest 24h gain</h2>
        {top ? <><Link className="rb-coin-top" href={workspaceCoinHref(top.id)} prefetch={false}><CoinIcon coin={top} />{top.symbol} <Change change={top.change_24h} /></Link><p>{top.name}</p></>
          : <><strong>—</strong><p>No current gains in this snapshot</p></>}
      </article>
      <article>
        <h2>Tracked 24h volume</h2>
        <strong>{volume.length ? compact.format(trackedVolume) : "—"}</strong>
        <p>Combined volume across {volume.length} current readings</p>
      </article>
    </div>}
    <div className="rb-coin-panel">
      <div className="rb-coin-toolbar">
        <div className="rb-coin-tabs" role="group" aria-label="Filter cryptocurrency markets">
          {views.map(tab => <button key={tab} type="button" aria-pressed={view === tab} onClick={() => selectView(tab)}>
            {tab === "Watchlist" && <Star size={14} aria-hidden="true" />}{tab}{tab === "Watchlist" && saved.length > 0 && <span>{saved.length}</span>}
          </button>)}
        </div>
        <div className="rb-coin-controls">
          <label className="rb-coin-search"><Search size={16} aria-hidden="true" />
            <input type="search" aria-label="Search coins by name or ticker" placeholder="Search coins" value={query} onChange={event => {
              setQuery(event.target.value);
              setSize(20);
            }} />
          </label>
          <button className="rb-coin-refresh" type="button" aria-label="Refresh market prices" title="Refresh market prices"
            onClick={market.refresh} disabled={market.loading}><RefreshCw size={16} aria-hidden="true" /></button>
        </div>
      </div>
      <div className="rb-coin-panel-meta">
        {market.snapshot && <p>{cryptoCoverageLabel(market.snapshot)} · USD</p>}
        {market.snapshot && <MarketSource snapshot={market.snapshot} now={market.now} />}
      </div>
      {notice && <p className="rb-coin-watch-note" role="status">{notice}</p>}
      {market.failed && <p className="rb-coin-empty" role="status">{market.snapshot
        ? "Refresh interrupted. Showing the last received snapshot." : "Market prices are temporarily unavailable."}</p>}
      {!market.snapshot && market.loading && <p className="rb-coin-empty" role="status">Loading market prices…</p>}
      {market.snapshot && view === "Watchlist" && <p className="rb-coin-watch-note">Saved in this browser{unavailableSaved > 0 && " · " + unavailableSaved + " saved outside the current snapshot"}</p>}
      {market.snapshot && rows.length === 0 && <p className="rb-coin-empty" role="status">{view === "Watchlist" && saved.length === 0
        ? <>Save coins with the star next to their name. <button type="button" onClick={() => selectView("All coins")}>Browse all coins</button></>
        : term ? "No coins in this view match the search."
          : "No coins in this view right now."}</p>}
      {rows.length > 0 && <>
        <div className="rb-coin-table-scroll"><table className="rb-coin-table">
          <thead><tr>
            <th scope="col"><span className="rb-coin-sr-only">Watchlist</span></th>
            {header(columns[0])}
            <th scope="col" className="rb-coin-name">Coin</th>
            {columns.slice(1).map(header)}
            <th scope="col" data-priority="detail">Last 7 days</th>
          </tr></thead>
          <tbody>{rows.slice(0, size).map(coin => <tr key={coin.id}>
            <td><WatchButton coin={coin} saved={saved.includes(coin.id)} toggle={() => toggle(coin.id)} /></td>
            <td data-priority="rank" className="rb-coin-rank">{coin.rank ?? "—"}</td>
            <th scope="row" className="rb-coin-name">
              <Link href={workspaceCoinHref(coin.id)} prefetch={false}><CoinIcon coin={coin} /><span><strong>{coin.name}</strong><small>{coin.symbol}</small></span></Link>
            </th>
            <td className="rb-coin-quote">{cryptoQuoteState(coin, market.snapshot, market.now, market.failed) === "unavailable" ? "—" : value(coin.price_usd, money)}{cryptoQuoteState(coin, market.snapshot, market.now, market.failed) !== "fresh" && <small>{cryptoQuoteState(coin, market.snapshot, market.now, market.failed) === "stale" ? "Last available · Stale" : "Unavailable"}</small>}</td>
            <td data-priority="detail"><Change change={coin.change_1h} /></td>
            <td><Change change={coin.change_24h} /></td>
            <td data-priority="detail"><Change change={coin.change_7d} /></td>
            <td data-priority="detail">{value(coin.market_cap_usd, compact)}</td>
            <td data-priority="detail">{value(coin.volume_24h_usd, compact)}</td>
            <td data-priority="detail"><Sparkline points={coin.sparkline_7d} /></td>
          </tr>)}</tbody>
        </table></div>
        <div className="rb-coin-pagination">
          <span>Showing {Math.min(size, rows.length)} of {rows.length} coins</span>
          {size < rows.length && <button type="button" onClick={() => setSize(previous => previous + 20)}>Show more coins <ArrowRight size={14} aria-hidden="true" /></button>}
        </div>
      </>}
    </div>
  </section>;
}

export function CryptoCoinHeading({ coin }: { coin: CryptoMarketRow }) {
  const { saved, toggle, notice } = useWorkspaceWatchlist("crypto");
  return <div className="rb-coin-page-heading">
    <CoinIcon coin={coin} />
    <h2 className="rb-asset-name">{coin.name} <small>{coin.symbol}</small></h2>
    <WatchButton coin={coin} saved={saved.includes(coin.id)} toggle={() => toggle(coin.id)} />
    {notice && <p className="rb-coin-watch-notice" role="status">{notice}</p>}
  </div>;
}

export function CryptoPricePanels({ coin, snapshot, now }: { coin: CryptoMarketRow; snapshot: Markets; now: number }) {
  const hasHistory = coin.sparkline_7d.length > 1 && coin.sparkline_7d.every(Number.isFinite);
  return <div className="rb-coin-detail-grid">
    <section className="rb-coin-price">
      <h2>Price</h2>
      <p className="rb-coin-large-price">{cryptoQuoteState(coin, snapshot, now) === "unavailable" ? "—" : value(coin.price_usd, money)} <span className="rb-coin-daily-change"><Change change={coin.change_24h} /><small>24h</small></span></p>
      <p className="rb-coin-observed">{coin.observed_at
        ? <>{recent(coin, now) && snapshot.freshness.status === "fresh" ? "Observed" : "Last available observation"} · <time dateTime={coin.observed_at}>{stamp(coin.observed_at)}</time></>
        : "Observation time unavailable"}</p>
      <div className="rb-coin-chart-heading"><h3>Last 7 days</h3>{hasHistory && <span>USD · {money.format(Math.min(...coin.sparkline_7d))}–{money.format(Math.max(...coin.sparkline_7d))}</span>}</div>
      <Sparkline points={coin.sparkline_7d} large label={`${coin.name} · 7-day price history in USD`} />
      {hasHistory && <div className="rb-coin-chart-range"><span>7 days ago</span><span>Latest available</span></div>}
      <MarketSource snapshot={snapshot} now={now} />
    </section>
    <section className="rb-coin-stat">
      <h2>Market data</h2>
      <p className="rb-coin-coverage">{snapshot.data.coverage === "tracked_basket" ? "Tracked basket · no global market-cap rank or 7-day series is supplied." : snapshot.data.coverage === "catalog" ? cryptoCoverageLabel(snapshot) : "Market-cap ranked coverage from the source snapshot."}</p>
      <dl>
        <div><dt>Market cap rank</dt><dd>{coin.rank ?? "—"}</dd></div>
        <div><dt>Market cap</dt><dd>{value(coin.market_cap_usd, compact)}</dd></div>
        <div><dt>Volume (24h)</dt><dd>{value(coin.volume_24h_usd, compact)}</dd></div>
        <div><dt>1h change</dt><dd><Change change={coin.change_1h} /></dd></div>
        <div><dt>24h change</dt><dd><Change change={coin.change_24h} /></dd></div>
        <div><dt>7d change</dt><dd><Change change={coin.change_7d} /></dd></div>
      </dl>
    </section>
  </div>;
}
