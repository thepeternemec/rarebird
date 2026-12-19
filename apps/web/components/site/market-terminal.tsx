"use client";

import Link from "next/link";
import { createPortal } from "react-dom";
import CryptoMark from "./crypto-mark";
import { useRouter } from "next/navigation";
import { useEffect, useId, useMemo, useRef, useState, useTransition } from "react";
import { ArrowDownRight, ArrowUpRight, RefreshCw, Star, ChevronDown, ListFilter, X, Newspaper, Sparkles, Flame, ArrowUpDown } from "lucide-react";
import { SEED_BEATS, type CryptoMarketRow } from "@rarebird/contracts";
import type { workspaceSelection } from "@/lib/workspace-selection";
import { useWorkspaceWatchlist } from "@/lib/use-workspace-watchlist";
import { workspaceAssetHref, workspaceCoinHref } from "@/lib/workspace-links";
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

const coinMarks: Record<string, string> = { bitcoin: "BTC", ethereum: "ETH", solana: "SOL", hyperliquid: "HYPE" };
const equityColors: Record<string, string> = { NVDA: "#65991a", MSFT: "#187ec1", AAPL: "#596273", TSLA: "#c93741", META: "#186be3", GOOGL: "#4285ea", AMZN: "#c96b12" };
const colors = ["#5d669d", "#9d556a", "#097b78", "#62768e", "#446dc1", "#985d31", "#8465ab"];
function AssetMark({ ticker, coinId }: { ticker: string; coinId?: string }) {
  const logo = coinId && coinMarks[coinId];
  if (logo && logo === ticker) return <CryptoMark ticker={ticker} />;
  if (coinId === "tether" && ticker === "USDT") return <svg className="crypto-mark" viewBox="0 0 32 32" aria-hidden="true">
    <circle cx="16" cy="16" r="16" fill="#24ab88" />
    <path d="M7.5 7h17v4h-6v15h-5V11h-6z" fill="#fff" />
    <ellipse cx="16" cy="16" rx="11" ry="2.4" fill="none" stroke="#fff" strokeWidth="1.25" />
  </svg>;
  if (coinId === "usd-coin" && ticker === "USDC") return <svg className="crypto-mark" viewBox="0 0 32 32" aria-hidden="true">
    <circle cx="16" cy="16" r="16" fill="#2775ca" />
    <path d="M11 6Q-1 16 11 26M21 6Q33 16 21 26M16 7v3m0 12v3m4-12c-1-5-9-4-8 0s9 2 8 6-7 4-8 0" fill="none" stroke="#fff" strokeWidth="2" />
  </svg>;
  if (coinId === "binancecoin" && ticker === "BNB") return <svg className="crypto-mark" viewBox="0 0 32 32" aria-hidden="true">
    <circle cx="16" cy="16" r="16" fill="#e8aa05" />
    <path d="M16 5 9 12l3 3 4-4 4 4 3-3zm0 22-7-7 3-3 4 4 4-4 3 3zM4 16l3-3 3 3-3 3zm9 0 3-3 3 3-3 3zm9 0 3-3 3 3-3 3z" fill="#fff" />
  </svg>;
  if (coinId === "ripple" && ticker === "XRP") return <svg className="crypto-mark" viewBox="0 0 32 32" aria-hidden="true">
    <circle cx="16" cy="16" r="16" fill="#07090e" />
    <path d="M6 8l7 6q3 2 6 0l7-6M6 24l7-6q3-2 6 0l7 6" fill="none" stroke="#fff" strokeWidth="2.5" />
  </svg>;
  if (!coinId && ticker === "MSFT") return <svg className="crypto-mark" viewBox="0 0 32 32" aria-hidden="true">
    <rect width="32" height="32" rx="9" fill="#f3f5f7" />
    <path fill="#f35325" d="M6 6h9.5v9.5H6z" /><path fill="#81bc06" d="M16.5 6H26v9.5h-9.5z" />
    <path fill="#05a6f0" d="M6 16.5h9.5V26H6z" /><path fill="#ffba08" d="M16.5 16.5H26V26h-9.5z" />
  </svg>;
  if (!coinId && ticker === "AAPL") return <svg className="crypto-mark" viewBox="0 0 32 32" aria-hidden="true">
    <rect width="32" height="32" rx="9" fill="#f3f5f7" />
    <path d="M16 10c-.4-2.6 1.7-5.3 4.5-5.8.2 2.8-1.6 5-4.5 5.8M24 12c-3.7 2.3-3.4 6.7.7 8.5-1.8 4.3-3.5 6.2-5.1 6.2-1 0-2.4-.9-3.8-.9-1.6 0-2.4.9-3.7.9-2.9 0-6.3-6.4-6.3-10.2 0-3.9 2.3-6.4 5.4-6.4 1.9 0 3.3 1.1 4.6 1.1 1.7 0 5.2-3 8.2.8" fill="#10141c" />
  </svg>;
  const color = colors[(ticker.charCodeAt(0) + ticker.charCodeAt(ticker.length - 1)) % colors.length];
  return <i className="asset-mark" aria-hidden="true" style={{ backgroundColor: (!coinId && equityColors[ticker]) || color }}>{ticker.slice(0, 1)}</i>;
}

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
  // On a phone the asset list is a pop-up beside the search field, not a block of the page.
  const [assetsOpen, setAssetsOpen] = useState(false);
  const [coverageOpen, setCoverageOpen] = useState(false);
  const [sort, setSort] = useState<"default" | "up" | "down">("default");
  const [portal, setPortal] = useState<HTMLElement | null>(null);
  const [watchHost, setWatchHost] = useState<HTMLElement | null>(null);
  const savedTab = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    setPortal(document.getElementById("desk-search"));
    setWatchHost(document.getElementById("desk-asset-watchlist"));
  }, []);
  function openWatchlist() {
    setListMode("saved");
    setAssetsOpen(window.matchMedia("(max-width: 760px)").matches);
    requestAnimationFrame(() => {
      savedTab.current?.focus({ preventScroll: true });
      savedTab.current?.scrollIntoView({ block: "nearest" });
    });
  }
  const isStock = selection.market === "equity";
  const currentVenue = useSavedContracts(hyperliquid, snapshotTime);
  useEffect(() => {
    if (!assetsOpen) return;
    const close = (event: KeyboardEvent) => { if (event.key === "Escape") setAssetsOpen(false); };
    document.addEventListener("keydown", close);
    return () => document.removeEventListener("keydown", close);
  }, [assetsOpen]);
  const screen = useAttentionFeed(isStock ? "equity" : "crypto", revision), crypto = useCryptoMarkets(!isStock);
  const watch = useWorkspaceWatchlist(selection.market);
  const coins = useMemo(() => [...(crypto.snapshot?.data.assets ?? [])].sort((a, b) =>
    (b.market_cap_usd ?? 0) - (a.market_cap_usd ?? 0)), [crypto.snapshot]);
  const selectedCoinId = selection.coinId ?? (selection.asset ? cryptoCatalogProviderId(selection.asset.beat_id) : selection.unavailable ? undefined : "bitcoin");
  const coin = coins.find(row => row.id === selectedCoinId);
  const asset = selection.asset ?? (selection.unavailable ? undefined : selection.coinId ? cryptoCatalogAssetForCoinId(selection.coinId)
    : catalog.find(row => row.ticker === (isStock ? "AAPL" : "BTC") && row.asset === selection.market));
  const cryptoState = cryptoQuoteState(coin, crypto.snapshot, crypto.now, crypto.failed);
  const stocks = useMemo(() => [...stockCatalog].sort((a, b) => {
    const featured = ["AAPL", "NVDA", "MSFT", "TSLA", "AMZN", "GOOGL", "META"];
    const x = featured.indexOf(a.ticker), y = featured.indexOf(b.ticker);
    return (x < 0 ? 99 : x) - (y < 0 ? 99 : y) || a.label.localeCompare(b.label);
  }), []);
  const visibleStocks = stocks.filter(row => listMode !== "saved" || watch.saved.includes(row.ticker)).slice(0, limit);
  const visibleCoins = coins.filter(row => listMode !== "saved" || watch.saved.includes(row.id)).slice(0, limit);
  const priceAssets = isStock ? [...(asset ? [asset] : []), ...visibleStocks] : [];
  const prices = useSignalPrices(priceAssets), stockData = prices.stocks?.data;
  const candidatePrice = asset ? stockPriceFor(stockData, asset.beat_id) : undefined;
  const price = candidatePrice?.symbol === asset?.ticker ? candidatePrice : undefined;
  const quote = asset && stockData?.quotes[asset.beat_id]?.symbol === asset.ticker ? stockData.quotes[asset.beat_id] : undefined;
  const freshFeed = !!screen.data && Date.parse(screen.data.generated_at) <= screen.now && Date.parse(screen.data.valid_until) > screen.now;
  const assessment = freshFeed ? screen.data?.ranking.find(row => row.beat_id === asset?.beat_id && Date.parse(row.expires_at) > screen.now) : undefined;
  const measurement = assessment?.market;
  const guidance = asset ? assetGuidance(freshFeed ? assessment ?? null : null, screen.now) : null;
  const topEntry = freshFeed ? homeAttentionEntries(screen.data, isStock ? "equity" : "crypto", screen.now)[0] : undefined;
  const topSignalGuidance = topEntry?.assessment ? assetGuidance(topEntry.assessment, screen.now) : null;
  const focusedName = asset?.label ?? coin?.name ?? selection.coinId ?? "Choose an asset";
  const symbol = asset?.ticker ?? coin?.symbol.toUpperCase() ?? "—";
  const currentPrice = isStock ? price?.price : cryptoState === "unavailable" ? null : coin?.price_usd;
  const priceChange = isStock ? price?.change_percent : cryptoState === "unavailable" || coin?.change_24h == null ? null : coin.change_24h * 100;
  const observed = isStock ? price?.observed_at : coin?.observed_at;
  const assetWindow = useRef<HTMLElement>(null);
  useEffect(() => {
    if (window.location.hash !== "#asset-window") return;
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
  const ordered = sort === "default" ? rows : [...rows].sort((a, b) => a.delta == null ? b.delta == null ? 0 : 1 : b.delta == null ? -1 : (sort === "up" ? b.delta - a.delta : a.delta - b.delta));
  const perp = !isStock && asset ? currentVenue?.perps.find(row => row.beat_id === asset.beat_id) : undefined;
  const series = isStock ? null : recordedSeries(cryptoState === "unavailable" ? undefined : coin, perp);
  // The provider defines stock change as (latest / previous close - 1) × 100.
  const priorClose = price && price.change_percent != null && price.change_percent > -100
    ? price.price / (1 + price.change_percent / 100) : null;
  const assessmentNote = assessment?.finding.replaceAll("_", " ") ?? "No current finding";
  const priceLabel = price ? { trade: "Last trade", minute_close: "Minute close", daily_close: "Session close", midpoint: "Bid–ask midpoint" }[price.kind] : "Price unavailable";
  const total = isStock ? stocks.length : coins.length;
  const chart = series ? <PriceChart name={focusedName} series={series} key={selectedKey} /> :
    <PerformanceChart name={focusedName} stock={isStock} rows={rows} focus={focus} />;
  return <div className="tw-terminal asset-desk" aria-busy={pending}>
    {portal ? createPortal(<>{search}<kbd className="asset-keyhint" aria-hidden="true">/</kbd></>, portal) : search}
    {watchHost && createPortal(
      <button type="button" className="desk-watch-link" aria-label="Watchlist" aria-controls="tw-asset-sheet" onClick={openWatchlist}>
        <Star size={16} aria-hidden="true" /><span>Watchlist</span>
      </button>, watchHost)}
    {selection.unavailable && <p className="tw-selection-notice" role="status">That asset is unavailable. Search by its exact name or ticker.</p>}
    <div className="tw-layout">
      {assetsOpen && <button className="tw-sheet-backdrop" type="button" tabIndex={-1} aria-label="Close asset list" onClick={() => setAssetsOpen(false)} />}
      <article ref={assetWindow} id="asset-window" tabIndex={-1} className="tw-asset-window" aria-label={`${focusedName} trader window`}>
        <header className="tw-asset-heading">
          <div className="asset-heading-row">
            <AssetMark ticker={symbol} coinId={isStock ? undefined : selectedCoinId} />
            <div className="tw-asset-name"><h1>{focusedName}</h1><span>{symbol}</span></div>
            <div className="asset-tools">
              <button className="tw-assets-trigger" type="button" aria-expanded={assetsOpen} aria-controls="tw-asset-sheet"
                onClick={() => setAssetsOpen(value => !value)}><ListFilter size={17} aria-hidden="true" /><span>Assets</span></button>
              <button className="tw-refresh" type="button" aria-label="Refresh" title="Refresh" onClick={refresh}><RefreshCw size={17} aria-hidden="true" /></button>
              {asset ? <ShareDiscovery key={asset.beat_id} asset={{ ...asset, asset: isStock ? "equity" : "crypto" }} />
                : !isStock && coin && <ShareDiscovery key={coin.id} view={{
                    kind: "asset view", subject: symbol, path: `${workspaceCoinHref(coin.id)}#asset-window`,
                    description: `${coin.name} · Explore the latest available price, market cap and volume.`
                  }} />}
              {selectedKey && <button className="asset-save" type="button" onClick={() => watch.toggle(selectedKey)} aria-label={`${watch.saved.includes(selectedKey) ? "Unsave" : "Save"} ${focusedName} to watchlist`} aria-pressed={watch.saved.includes(selectedKey)}>
                <Star size={18} aria-hidden="true" fill={watch.saved.includes(selectedKey) ? "currentColor" : "none"} />
              </button>}
            </div>
          </div>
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
      </article>
      <aside id="tw-asset-sheet" className="tw-watchlist" data-open={assetsOpen || undefined}
        aria-label={isStock ? "Stock watchlist" : "Crypto watchlist"}>
        <div className="tw-watchlist-tabs">
          <button type="button" className="tw-sheet-close" aria-label="Close asset list" onClick={() => setAssetsOpen(false)}><X size={14} aria-hidden="true" /></button>
          <button type="button" aria-pressed={listMode === "all"} onClick={() => setListMode("all")}>All assets</button>
          <button type="button" ref={savedTab} aria-pressed={listMode === "saved"} onClick={() => setListMode("saved")}><Star size={14} />Saved</button>
        </div>
        <div className="tw-list-label"><span>{isStock ? "Stock" : "Coin"}</span>
          <button onClick={() => setSort(sort === "default" ? "up" : sort === "up" ? "down" : "default")} type="button"
            aria-label={`Sort loaded assets by change. ${sort === "default" ? "Default" : sort === "up" ? "Highest first" : "Lowest first"}`}>
            USD / {isStock ? "vs close" : "24h"}{sort === "default" ? <ArrowUpDown size={13} aria-hidden="true" /> : <span aria-hidden="true">{sort === "up" ? "↓" : "↑"}</span>}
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
              <span><b>{money(item.price)}</b><Move value={item.delta} />{item.stale && <small>Stale</small>}</span>
            </Link>
          </div>)}
          {!rows.length && <p className="tw-empty">{listMode === "saved" ? "Save assets with the star." : crypto.loading ? "Loading prices…" : "No prices available."}</p>}
          {total > limit && listMode === "all" && <button className="tw-more-assets" type="button" onClick={() => setLimit(value => value + 50)}>More assets <ChevronDown size={14} /></button>}
        </div>
        <div className="tw-watchlist-foot" role="status">{watch.notice ?? `${ordered.length} of ${total} assets · Saved in this browser`}</div>
      </aside>
    </div>
    {!!currentVenue?.perps.length && <CryptoPerps snapshot={currentVenue} />}
    {asset && <div id="signal">
      <PredictionEngineCard guidance={guidance} loading={screen.loading} failed={screen.failed} subject={asset.ticker}
        topSignal={!guidance ? topSignalGuidance && topEntry ? { href: workspaceAssetHref(topEntry.beat_id),
          label: `Top ${isStock ? "stock" : "crypto"} signal now: ${topSignalGuidance.subject} — ${topSignalGuidance.verdict}` }
          : topEntry?.report ? { href: workspaceAssetHref(topEntry.beat_id), label: `Top ${isStock ? "stock" : "crypto"} headline to verify: ${topEntry.ticker} — ${topEntry.report.title}` } : null : null} />
    </div>}
    <MarketSpotlightPanel {...screen} asset={isStock ? "equity" : "crypto"} />
    <footer className="tw-statusbar"><span>Prices are observations · TypeSafe scores measure the evidence</span><span>{asset?.beat_id ?? "Identity unresolved"}</span></footer>
  </div>;
}
