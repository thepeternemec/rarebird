"use client";

import Link from "next/link";
import { createPortal } from "react-dom";
import AssetMark from "./asset-mark";
import MovementBoard, { AssetMovement } from "./movement-board";
import { movementRows } from "@/lib/movement";
import { useRouter } from "next/navigation";
import { useEffect, useId, useMemo, useRef, useState, useTransition } from "react";
import { ArrowDownRight, ArrowUpRight, RefreshCw, Star, ChevronDown, ListFilter, X, Newspaper, Sparkles, Flame, ArrowUpDown } from "lucide-react";
import { SEED_BEATS, type CryptoMarketRow } from "@rarebird/contracts";
import type { workspaceSelection } from "@/lib/workspace-selection";
import { useWorkspaceWatchlist } from "@/lib/use-workspace-watchlist";
import { workspaceAssetHref, workspaceCoinHref, workspaceMarketHref } from "@/lib/workspace-links";
import type { HyperliquidWorkspaceSnapshot } from "@rarebird/api";
import RelatedHyperliquidContracts, { CryptoPerps, useSavedContracts } from "./related-hyperliquid-contracts";
import CatalogSearch from "./catalog-search";
import { cryptoCoverageLabel, cryptoQuoteState, useCryptoMarkets } from "./crypto-market-board";
import { useAttentionFeed } from "./use-attention-feed";
import { cryptoCatalogAssetForCoinId, cryptoCatalogProviderId, type LookupAsset } from "./landing-lookup-data";
import { stockPriceFor, useSignalPrices } from "./signal-prices";
import TraderEvidencePanel, { traderTime } from "./trader-evidence-panel";
import ShareDiscovery from "./share-discovery";
import { MarketSpotlightPanel } from "./market-spotlight";
import PredictionEngineCard from "./prediction-engine";
import { assetGuidance } from "@/lib/investor-guidance";
import { homeAttentionEntries } from "@/lib/home-attention";
import "./trader-workspace.css";
import "./trader-refresh.css";
import "./asset-terminal.css";

const catalog: LookupAsset[] = SEED_BEATS.map(row => ({ beat_id: row.beat_id, ticker: row.ticker, label: row.label, asset: row.asset ?? "equity" }));
const stockCatalog = catalog.filter(row => row.asset === "equity");
const money = (value: number | null | undefined) => typeof value === "number" && Number.isFinite(value) ? new Intl.NumberFormat("en-US", { style: "currency", currency: "USD", maximumSignificantDigits: 7 }).format(value) : "—";
const compact = (value: number | null | undefined) => typeof value === "number" && Number.isFinite(value) ? new Intl.NumberFormat("en-US", { notation: "compact", maximumFractionDigits: 2 }).format(value) : "—";
const change = (value: number | null | undefined) => typeof value === "number" && Number.isFinite(value) ? `${value > 0 ? "+" : ""}${value.toFixed(2)}%` : "—";
const bps = (value: number | undefined) => value === undefined ? "—" : `${value.toFixed(1)} bp`;
function Move({ value }: { value?: number | null }) {
  return <span className="tw-move" data-direction={value == null || value === 0 ? "flat" : value > 0 ? "up" : "down"}>{value != null && (value > 0 ? <ArrowUpRight size={13} aria-hidden="true" /> : value < 0 ? <ArrowDownRight size={13} aria-hidden="true" /> : null)}{change(value)}</span>;
}
function Stat({ label, value, note }: { label: string; value: string; note?: string }) {
  return <div className="tw-stat"><dt>{label}</dt><dd>{value}</dd>{note && <small>{note}</small>}</div>;
}
type AssetRow = {
  key: string; href: string; ticker: string; name: string;
  price?: number | null; delta?: number | null; selected: boolean; stale?: boolean;
};

type Series = { values: number[]; times?: number[] };
function recordedSeries(coin?: CryptoMarketRow, perp?: HyperliquidWorkspaceSnapshot["perps"][number]): Series | null {
  const marks = perp?.mark_history;
  if (perp && marks && marks.length > 1 && marks.at(-1)?.observed_at === perp.observed_at) {
    const times = marks.map(row => Date.parse(row.observed_at));
    const values = marks.map(row => row.mark_price);
    if (times.every((t, i) => Number.isFinite(t) && t <= Date.parse(perp.observed_at) && (!i || t > times[i-1]!))
      && values.every(value => Number.isFinite(value) && value > 0)) return { times, values };
  }
  const values = coin?.sparkline_7d;
  return values && values.length > 1 && values.every(value => Number.isFinite(value) && value > 0) ? { values } : null;
}

function PriceChart({ name, series }: { name: string; series: Series }) {
  const id = useId();
  const [hover, setHover] = useState<number | null>(null);
  const { values, times } = series;
  const last = values.length - 1;
  const low = Math.min(...values), high = Math.max(...values);
  const base = times?.[0] ?? 0, span = (times?.[last] ?? last) - base;
  const x = (index: number) => 500 * ((times?.[index] ?? index) - base) / span;
  const y = (index: number) => high > low ? 158 - (values[index]! - low) / (high - low) * 146 : 85;
  const line = values.map((_, i) => `${x(i)},${y(i)}`).join(" ");
  const index = Math.min(hover ?? last, last);
  const at = (i: number) => times ? new Date(times[i]!).toISOString().slice(11, 16) : "";
  const inspect = (fraction: number) => {
    let next = 0;
    for (let i = 1; i < values.length; i++) if (Math.abs(x(i)/500 - fraction) < Math.abs(x(next)/500 - fraction)) next = i;
    setHover(next);
  };
  return <figure className="tw-price-history" data-trend={values[last]! === values[0] ? "flat" : values[last]! > values[0]! ? "up" : "down"}>
    <figcaption><span>{times ? "Hyperliquid perp mark" : "7-day price history"}</span><b>{hover != null && times && at(index) + " · "}{money(values[index])}</b></figcaption>
    <div className="asset-chart-plot">
      <svg viewBox="0 0 500 170" preserveAspectRatio="none" role="img" aria-label={times ? `${name} Hyperliquid perpetual mark prices in USD` : `${name} recorded seven-day prices`}
        onPointerMove={event => {
          const box = event.currentTarget.getBoundingClientRect();
          inspect((event.clientX - box.left) / box.width);
        }} onPointerLeave={() => setHover(null)}>
        <defs><linearGradient id={id} x2="0%" y2="100%"><stop stopColor="currentColor" stopOpacity=".26" /><stop offset="100%" stopColor="currentColor" stopOpacity=".015" /></linearGradient></defs>
        {[12, 85, 158].map(v => <line key={v} x1={0} x2={500} y1={v} y2={v} vectorEffect="non-scaling-stroke" stroke="var(--desk-line)" strokeDasharray="3 4" />)}
        <polygon points={`0,170 ${line} 500,170`} fill={`url(#${id})`} />
        <polyline points={line} fill="none" stroke="currentColor" strokeLinejoin="round" strokeWidth="2.2" vectorEffect="non-scaling-stroke" />
        {hover != null && <line x1={x(index)} x2={x(index)} y1={0} y2={170} stroke="currentColor" strokeDasharray="3 3" />}
      </svg>
      <i style={{ left: `${x(index) / 5}%`, top: `${y(index) / 1.7}%` }} />
      <input className="asset-chart-seek" type="range" min={0} max={last} value={index} aria-label="Inspect chart observations"
        aria-valuetext={`${money(values[index])}${times ? " at " + at(index) + " UTC" : ""}`}
        onChange={event => setHover(Number(event.currentTarget.value))} onBlur={() => setHover(null)} />
    </div>
    <div className="asset-chart-axis">{times ? <><span>{at(0)} UTC</span><span>{at(last)} UTC</span></> : <><span>Low {money(low)}</span><span>High {money(high)}</span></>}</div>
  </figure>;
}

function PerformanceChart({ name, rows, stock, focus }: { name: string; rows: AssetRow[]; stock: boolean; focus: AssetRow }) {
  const compared = [focus, ...rows.filter(row => row.key !== focus.key)]
    .filter(row => !row.stale && row.price != null && Number.isFinite(row.delta)).slice(0, 6)
    .sort((a, b) => b.delta! - a.delta!);
  if (!compared.length) return null;
  const range = Math.max(...compared.map(row => Math.abs(row.delta!)));
  const polarity = compared.every(row => row.delta! >= 0) ? "positive" : compared.every(row => row.delta! <= 0) ? "negative" : "mixed";
  return <figure className="asset-compare" data-range={polarity} aria-label={`${name} price comparison`}>
    <figcaption>Price change <span>{stock ? "vs prior close" : "past 24h"}</span></figcaption>
    {compared.map(row => <Link key={row.key} href={row.href} scroll={false} prefetch={false} data-selected={row.selected}
      title={row.name} aria-label={`View ${row.name} · ${change(row.delta)}`} data-direction={row.delta! > 0 ? "up" : row.delta! < 0 ? "down" : "flat"}>
      <b>{row.ticker}</b>
      <span><i style={{ width: `${range ? (polarity === "mixed" ? 49 : 100) * Math.abs(row.delta!) / range : 0}%` }} /></span>
      <strong>{change(row.delta)}</strong>
    </Link>)}
  </figure>;
}
export default function MarketTerminal({ selection, hyperliquid, snapshotTime }: {
  selection: ReturnType<typeof workspaceSelection>; hyperliquid?: HyperliquidWorkspaceSnapshot | null; snapshotTime?: number;
}) {
  const router = useRouter(), searchId = useId();
  const [pending, transition] = useTransition(), [revision, setRevision] = useState(0);
  const [listMode, setListMode] = useState<"all" | "saved">("all"), [limit, setLimit] = useState(50);
  // The desktop list becomes a sheet on phones.
  const [assetsOpen, setAssetsOpen] = useState(false);
  const [coverageOpen, setCoverageOpen] = useState(false);
  const [sort, setSort] = useState<"default" | "up" | "down">("default");
  const [portal, setPortal] = useState<HTMLElement | null>(null);
  const [watchHost, setWatchHost] = useState<HTMLElement | null>(null);
  const savedTab = useRef<HTMLButtonElement>(null);
  const allTab = useRef<HTMLButtonElement>(null);
  const sheetTrigger = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    setPortal(document.getElementById("desk-search"));
    setWatchHost(document.getElementById("desk-asset-watchlist"));
  }, []);
  function openList(mode: "saved" | "all", trigger: HTMLButtonElement) {
    const phone = window.matchMedia("(max-width: 760px)").matches;
    sheetTrigger.current = trigger;
    setListMode(mode);
    setAssetsOpen(phone);
    requestAnimationFrame(() => {
      const tab = mode === "saved" ? savedTab.current : allTab.current;
      tab?.focus({ preventScroll: true });
      if (!phone) tab?.scrollIntoView({ block: "nearest" });
    });
  }
  function closeList() {
    setAssetsOpen(false);
    sheetTrigger.current?.focus({ preventScroll: true });
  }
  const isStock = selection.market === "equity";
  const currentVenue = useSavedContracts(hyperliquid, snapshotTime);
  useEffect(() => {
    if (!assetsOpen) return;
    const close = (event: KeyboardEvent) => { if (event.key === "Escape") closeList(); };
    document.addEventListener("keydown", close);
    return () => document.removeEventListener("keydown", close);
  }, [assetsOpen]);
  const attention = useAttentionFeed(isStock ? "equity" : "crypto", revision, "expiry"), crypto = useCryptoMarkets(!isStock);
  const watch = useWorkspaceWatchlist(selection.market);
  const coins = useMemo(() => [...(crypto.snapshot?.data.assets ?? [])].sort((a, b) =>
    (b.market_cap_usd ?? 0) - (a.market_cap_usd ?? 0)), [crypto.snapshot]);
  const browsing = !selection.coinId && !selection.asset;
  const selectedCoinId = selection.coinId ?? (selection.asset ? cryptoCatalogProviderId(selection.asset.beat_id) : undefined);
  const coin = coins.find(row => row.id === selectedCoinId);
  const asset = selection.asset ?? (selection.coinId ? cryptoCatalogAssetForCoinId(selection.coinId) : undefined);
  const cryptoState = cryptoQuoteState(coin, crypto.snapshot, crypto.now, crypto.failed);
  const stocks = useMemo(() => [...stockCatalog].sort((a, b) => {
    const featured = ["AAPL", "NVDA", "MSFT", "TSLA", "AMZN", "GOOGL", "META"];
    const x = featured.indexOf(a.ticker), y = featured.indexOf(b.ticker);
    return (x < 0 ? 99 : x) - (y < 0 ? 99 : y) || a.label.localeCompare(b.label);
  }), []);
  const visibleStocks = stocks.filter(row => listMode !== "saved" || watch.saved.includes(row.ticker)).slice(0, limit);
  const visibleCoins = coins.filter(row => listMode !== "saved" || watch.saved.includes(row.id));
  const priceAssets = isStock ? [...(asset ? [asset] : []), ...visibleStocks] : [];
  const prices = useSignalPrices(priceAssets), stockData = prices.stocks?.data;
  // Reuse the quote clock on tabs that were suspended across a deadline.
  const screen = { ...attention, now: Math.max(attention.now, prices.now ?? 0, crypto.now) };
  const groups = useMemo(() => movementRows({ asset: selection.market, feed: screen.data, selectedId:asset?.beat_id,
    now: screen.now,
    freshCoins: isStock ? undefined : coins.filter(row => cryptoQuoteState(row, crypto.snapshot, crypto.now, crypto.failed) === "fresh"),
    stocks: isStock && !prices.stocks?.failed ? stockData : undefined,
  }), [selection.market, asset?.beat_id, screen.data, screen.now, crypto.now, crypto.snapshot, crypto.failed, coins, isStock, prices.stocks?.failed, stockData]);
  const candidatePrice = asset ? stockPriceFor(stockData, asset.beat_id) : undefined;
  const price = candidatePrice?.symbol === asset?.ticker ? candidatePrice : undefined;
  const quote = asset && stockData?.quotes[asset.beat_id]?.symbol === asset.ticker ? stockData.quotes[asset.beat_id] : undefined;
  const freshFeed = !!screen.data && Date.parse(screen.data.generated_at) <= screen.now && Date.parse(screen.data.valid_until) > screen.now;
  const assessment = freshFeed ? screen.data?.ranking.find(row => row.beat_id === asset?.beat_id && Date.parse(row.expires_at) > screen.now) : undefined;
  const measurement = assessment?.market;
  const guidance = asset ? assetGuidance(freshFeed ? assessment ?? null : null, screen.now) : null;
  const entries = useMemo(() => homeAttentionEntries(screen.data, selection.market, screen.now, 100),
    [screen.data, selection.market, screen.now]);
  const topEntry = entries[0];
  const lead = entries.find(entry => entry.report && entry.assessment?.finding !== "conflicting_evidence");
  const selectedEntry = entries.find(entry => entry.beat_id === asset?.beat_id && entry.ticker === asset?.ticker);
  const matching = freshFeed && screen.data?.status !== "unavailable"
    ? screen.data?.coverage.matching_status ?? screen.data?.status : "unavailable";
  const topSignalGuidance = topEntry?.assessment ? assetGuidance(topEntry.assessment, screen.now) : null;
  const focusedName = asset?.label ?? coin?.name ?? selection.coinId ?? "Choose an asset";
  const symbol = asset?.ticker ?? coin?.symbol.toUpperCase() ?? "—";
  const currentPrice = isStock ? price?.price : cryptoState === "unavailable" ? null : coin?.price_usd;
  const priceChange = isStock ? price?.change_percent : cryptoState === "unavailable" || coin?.change_24h == null ? null : coin.change_24h * 100;
  const observed = isStock ? price?.observed_at : coin?.observed_at;
  const assetWindow = useRef<HTMLElement>(null);
  useEffect(() => {
    if (window.location.hash !== "#asset-window" || !assetWindow.current) return;
    assetWindow.current?.focus({ preventScroll: true });
    assetWindow.current?.scrollIntoView({ block: "start" });
  }, [asset?.beat_id, selectedCoinId]);
  function choose(href: string) { setAssetsOpen(false); transition(() => router.push(href, { scroll: false })); }
  function refresh() { setRevision(value => value + 1); if (isStock) { prices.refresh(); } else { crypto.refresh(); if (snapshotTime) router.refresh(); } }
  const search = <CatalogSearch key={`${selection.market}:${selection.query}`} id={searchId} market={selection.market} initialQuery={selection.query}
    className="asset-catalog" onSelect={asset => choose(workspaceAssetHref(asset.beat_id))}
    marketCoins={isStock ? undefined : { coins, onSelect: id => choose(workspaceCoinHref(id)) }} />;
  const rows: AssetRow[] = isStock ? visibleStocks.map(item => {
    const row = stockPriceFor(stockData, item.beat_id);
    const quote = row?.symbol === item.ticker ? row : undefined;
    return { key: item.ticker, name: item.label, ticker: item.ticker, selected: asset?.beat_id === item.beat_id,
      price: quote?.price, delta: quote?.change_percent, href: workspaceAssetHref(item.beat_id) };
  }) : visibleCoins.map(item => {
    const state = cryptoQuoteState(item, crypto.snapshot, crypto.now, crypto.failed);
    return { key: item.id, name: item.name, ticker: item.symbol.toUpperCase(), selected: coin?.id === item.id,
      price: state === "unavailable" ? null : item.price_usd, stale: state === "stale",
      delta: state === "unavailable" || item.change_24h == null ? null : item.change_24h * 100, href: workspaceCoinHref(item.id) };
  });
  const selectedKey = isStock ? asset?.ticker : selectedCoinId;
  const focus: AssetRow = { name: focusedName, ticker: symbol, key: selectedKey ?? "", selected: true, delta: priceChange,
    stale: !isStock && cryptoState !== "fresh", price: currentPrice,
    href: asset ? workspaceAssetHref(asset.beat_id) : selectedCoinId ? workspaceCoinHref(selectedCoinId) : "" };
  const ordered = [...rows].sort((a, b) => {
    if (a.stale || a.delta == null) return b.stale || b.delta == null ? 0 : 1;
    if (b.stale || b.delta == null) return -1;
    if (sort === "default") return Math.abs(b.delta) - Math.abs(a.delta);
    return sort === "up" ? b.delta - a.delta : a.delta - b.delta;
  }).slice(0,limit);
  const perp = !isStock && asset ? currentVenue?.perps.find(row => row.beat_id === asset.beat_id) : undefined;
  const series = isStock || browsing ? null : recordedSeries(cryptoState === "unavailable" ? undefined : coin, perp);
  // The provider defines stock change as (latest / previous close - 1) × 100.
  const priorClose = price && price.change_percent != null && price.change_percent > -100
    ? price.price / (1 + price.change_percent / 100) : null;
  const assessmentNote = assessment?.finding.replaceAll("_", " ") ?? "No current finding";
  const priceLabel = price ? { trade: "Last trade", minute_close: "Minute close", daily_close: "Session close", midpoint: "Bid–ask midpoint" }[price.kind] : "Price unavailable";
  const total = isStock ? stocks.length : coins.length;
  const chart = browsing ? null : series ? <PriceChart name={focusedName} series={series} key={selectedKey} /> :
    <PerformanceChart name={focusedName} stock={isStock} rows={rows} focus={focus} />;
  const controls = <>
    <button className="tw-assets-trigger" type="button" aria-expanded={assetsOpen} aria-controls="tw-asset-sheet"
      onClick={event => openList("all", event.currentTarget)}><ListFilter size={17} aria-hidden="true" /><span>Assets</span></button>
    <button className="tw-refresh" type="button" aria-label="Refresh" title="Refresh" onClick={refresh}><RefreshCw size={17} aria-hidden="true" /></button>
  </>;
  return <div className="tw-terminal asset-desk" aria-busy={pending}>
    {portal ? createPortal(<>{search}<kbd className="asset-keyhint" aria-hidden="true">/</kbd></>, portal) : search}
    {watchHost && createPortal(
      <button type="button" className="desk-watch-link" aria-label="Watchlist" aria-controls="tw-asset-sheet" onClick={event => openList("saved", event.currentTarget)}>
        <Star size={16} aria-hidden="true" /><span>Watchlist</span>
      </button>, watchHost)}
    {selection.unavailable && <p className="tw-selection-notice" role="status">That asset is unavailable. Search by its exact name or ticker.</p>}
    <div className="tw-layout">
      {assetsOpen && <button className="tw-sheet-backdrop" type="button" tabIndex={-1} aria-label="Close asset list" onClick={closeList} />}
      {browsing ? <MovementBoard stock={isStock} groups={groups} lead={lead}
        newsStatus={screen.loading ? "loading" : matching === "partial" ? "partial" :
          matching === "ready" || matching === "empty" ? "ready" : "unavailable"}
        loading={screen.loading || (isStock ? !prices.stocks : crypto.loading)}
        tools={<div className="asset-tools">{controls}</div>}/> :
      <article ref={assetWindow} id="asset-window" tabIndex={-1} className="tw-asset-window" aria-label={`${focusedName} trader window`}>
        <header className="tw-asset-heading">
          <Link className="mv-back" href={workspaceMarketHref(selection.market)} prefetch={false}>← {isStock ? "Stock" : "Crypto"} movers</Link>
          <div className="asset-heading-row">
            <AssetMark ticker={symbol} coinId={isStock ? undefined : selectedCoinId} />
            <div className="tw-asset-name"><h1>{focusedName}</h1><span>{symbol}</span></div>
            <div className="asset-tools">
              {controls}
              {asset ? <ShareDiscovery key={asset.beat_id} asset={{ ...asset, asset: isStock ? "equity" : "crypto" }} />
                : !isStock && coin && <ShareDiscovery key={coin.id} view={{
                    kind: "asset view", subject: symbol, path: `${workspaceCoinHref(coin.id)}#asset-window`,
                    description: `${coin.name} · See the latest available moves and market context.`
                  }} />}
              {selectedKey && <button className="asset-save" type="button" onClick={() => watch.toggle(selectedKey)} aria-label={`${watch.saved.includes(selectedKey) ? "Unsave" : "Save"} ${focusedName} to watchlist`} aria-pressed={watch.saved.includes(selectedKey)}>
                <Star size={18} aria-hidden="true" fill={watch.saved.includes(selectedKey) ? "currentColor" : "none"} />
              </button>}
            </div>
          </div>
          <AssetMovement id={asset?.beat_id} groups={groups} entry={selectedEntry}/>
          <details className="mv-quote" key={selectedKey}>
            <summary>{chart ? "Price, chart & market data" : "Price & market data"} <ChevronDown size={16}/></summary>
            <div className="asset-summary">
              <div className="asset-quote">
                <div className="tw-main-price">
                  <strong>{money(currentPrice)}</strong><Move value={priceChange} />
                  <small>{priceChange == null ? "Change unavailable" : isStock ? "vs prior close" : "past 24h"} · {traderTime(observed)}</small>
                  {!isStock && cryptoState !== "fresh" && <small>{cryptoState === "stale" ? "Last available price · Stale" : asset && !selectedCoinId ? "No verified price identity · unmapped" : "Price unavailable"}</small>}
                  {(isStock ? prices.stocks?.failed : crypto.failed) && <small>Refresh unavailable · last received quote</small>}
                </div>
                <dl className="tw-market-stats">{isStock ? <>
                  {priorClose != null && price && <>
                    <Stat label="Prior close" value={money(+priorClose.toFixed(2))} />
                    <Stat label="Price change" value={money(+(price.price - priorClose).toFixed(2))} />
                  </>}
                  {quote && <Stat label="Bid / ask" value={`${money(quote.bid)} / ${money(quote.ask)}`} note={traderTime(quote.observed_at)} />}
                  {(quote || measurement?.spread_bps != null) && <Stat label="Spread" value={quote && quote.midpoint > 0 ? bps((quote.ask - quote.bid) / quote.midpoint * 10000) : bps(measurement?.spread_bps ?? undefined)} />}
                  {measurement && <>
                    <Stat label="Relative move" value={change(measurement.relative_return_percent)} note="vs SPY · measured window" />
                    <Stat label="Measured move" value={change(measurement.return_percent)} note={measurement.scope.split(";")[0]} />
                  </>}
                  <Stat label="Attention" value={assessmentNote} />
                  <Stat label="Quote" value={priceLabel} />
                </> : <>
                  <Stat label="Market cap" value={coin?.market_cap_usd == null ? "—" : `$${compact(coin.market_cap_usd)}`} note={coin?.rank ? `Market rank #${coin.rank}` : undefined} />
                  <Stat label="24h volume" value={coin?.volume_24h_usd == null ? "—" : `$${compact(coin.volume_24h_usd)}`} />
                  <Stat label="1h change" value={change(cryptoState === "unavailable" || coin?.change_1h == null ? null : coin.change_1h * 100)} />
                  <div className="tw-stat">
                    <dt>Price coverage</dt>
                    <dd>
                      <button className="asset-coverage" type="button" aria-expanded={coverageOpen} onClick={() => setCoverageOpen(value => !value)}>
                        {cryptoState === "fresh" ? "Fresh" : cryptoState === "stale" ? "Stale" : "Unavailable"} <ChevronDown size={14} aria-hidden="true" />
                      </button>
                      <small hidden={!coverageOpen}>{crypto.snapshot ? cryptoCoverageLabel(crypto.snapshot) : "Checking catalog price coverage"}</small>
                    </dd>
                  </div>
                </>}</dl>
                <p>{isStock ? `Alpaca · ${stockData?.feed.toUpperCase() ?? "checking feed"}` : crypto.snapshot ? <a href="https://www.coingecko.com/" target="_blank" rel="noreferrer">Data provided by CoinGecko</a> : "Checking price source"} · USD</p>
              </div>
              {chart}
            </div>
          </details>
          <nav className="asset-links" aria-label="On this page">
            <a href="#reporting"><Newspaper size={15} aria-hidden="true" />News</a>
            {asset && <a href="#signal"><Sparkles size={15} aria-hidden="true" />AI analysis</a>}
            <a href="#market-attention"><Flame size={15} aria-hidden="true" />Market attention</a>
          </nav>
        </header>
        {asset && currentVenue && <RelatedHyperliquidContracts beatId={asset.beat_id} snapshot={currentVenue} />}
        <div id="reporting">
          {asset ? <TraderEvidencePanel key={asset.beat_id} asset={asset} revision={revision} /> : <div className="tw-empty">{selection.coinId && !crypto.snapshot ? "Loading this coin’s exact identity…" : "No exact news-catalog identity matches this coin. Prices remain visible."}</div>}
        </div>
      </article>}
      <aside id="tw-asset-sheet" className="tw-watchlist" data-open={assetsOpen || undefined}
        aria-label={isStock ? "Stock watchlist" : "Crypto watchlist"}>
        <div className="tw-watchlist-tabs">
          <button type="button" className="tw-sheet-close" aria-label="Close asset list" onClick={closeList}><X size={14} aria-hidden="true" /></button>
          <button type="button" ref={allTab} aria-pressed={listMode === "all"} onClick={() => setListMode("all")}>All assets</button>
          <button type="button" ref={savedTab} aria-pressed={listMode === "saved"} onClick={() => setListMode("saved")}><Star size={14} />Saved</button>
        </div>
        <div className="tw-list-label"><span>{isStock ? "Stock" : "Coin"}</span>
          <button onClick={() => setSort(sort === "default" ? "up" : sort === "up" ? "down" : "default")} type="button"
            aria-label={`Sort available assets by change. ${sort === "default" ? "Largest move first" : sort === "up" ? "Highest first" : "Lowest first"}`}>
            {isStock ? "vs close" : "24h change"}{sort === "default" ? <ArrowUpDown size={13} aria-hidden="true" /> : <span aria-hidden="true">{sort === "up" ? "↓" : "↑"}</span>}
          </button>
        </div>
        <div className="tw-list" data-lenis-prevent>
          {ordered.map(item => <div className="tw-list-row" key={item.key} data-selected={item.selected}>
            <button className="tw-star" type="button" onClick={() => watch.toggle(item.key)} aria-label={`${watch.saved.includes(item.key) ? "Unsave" : "Save"} ${item.ticker}`} aria-pressed={watch.saved.includes(item.key)}>
              <Star size={14} fill={watch.saved.includes(item.key) ? "currentColor" : "none"} />
            </button>
            <Link href={item.href} scroll={false} prefetch={false} aria-current={item.selected ? "page" : undefined} onClick={() => setAssetsOpen(false)}>
              <AssetMark ticker={item.ticker} coinId={isStock ? undefined : item.key} />
              <span><strong>{item.ticker}</strong><small>{item.name}</small></span>
              <span><Move value={item.delta} />{item.stale && <small>Stale</small>}</span>
            </Link>
          </div>)}
          {!rows.length && <p className="tw-empty">{listMode === "saved" ? "Save assets with the star." : crypto.loading ? "Loading prices…" : "No prices available."}</p>}
          {total > limit && listMode === "all" && <button className="tw-more-assets" type="button" onClick={() => setLimit(value => value + 50)}>More assets <ChevronDown size={14} /></button>}
        </div>
        <div className="tw-watchlist-foot" role="status">{watch.notice ?? (listMode === "saved"
          ? `${watch.saved.length} saved in this browser` : `${ordered.length} of ${total} assets`)}</div>
      </aside>
    </div>
    {!browsing && !!currentVenue?.perps.length && <CryptoPerps snapshot={currentVenue} />}
    {asset && <div id="signal">
      <PredictionEngineCard guidance={guidance} loading={screen.loading} failed={screen.failed} subject={asset.ticker}
        topSignal={!guidance ? topSignalGuidance && topEntry ? { href: workspaceAssetHref(topEntry.beat_id),
          label: `Top ${isStock ? "stock" : "crypto"} signal now: ${topSignalGuidance.subject} — ${topSignalGuidance.verdict}` }
          : topEntry?.report ? { href: workspaceAssetHref(topEntry.beat_id), label: `Top ${isStock ? "stock" : "crypto"} headline to verify: ${topEntry.ticker} — ${topEntry.report.title}` } : null : null} />
    </div>}
    <MarketSpotlightPanel {...screen} asset={isStock ? "equity" : "crypto"} />
    <footer className="tw-statusbar"><span>Changes are measured. TypeSafe AI scores the reporting.</span><span>{browsing ? "Saved snapshots" : asset?.beat_id ?? "Identity unresolved"}</span></footer>
  </div>;
}
