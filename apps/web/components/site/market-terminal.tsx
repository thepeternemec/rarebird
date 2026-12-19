"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useId, useMemo, useRef, useState, useTransition } from "react";
import { ArrowDownRight, ArrowUpRight, RefreshCw, Star, ChevronDown, ListFilter, X } from "lucide-react";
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
function RecordedHistory({ coin }: { coin?: CryptoMarketRow }) {
  const points = coin?.sparkline_7d;
  if (!points || points.length < 2 || !points.every(Number.isFinite)) return null;
  const low = Math.min(...points), high = Math.max(...points), range = high - low;
  const line = points.map((value, i) => `${i / (points.length - 1) * 200},${range ? 44 - (value - low) / range * 40 : 24}`).join(" ");
  return <figure className="tw-price-history"><svg viewBox="0 0 200 48" role="img" aria-label={`${coin?.name} recorded seven-day prices`}><polyline points={line} fill="none" stroke="currentColor" strokeWidth="1.3" vectorEffect="non-scaling-stroke" /></svg><figcaption>Recorded 7-day price history</figcaption></figure>;
}

export default function MarketTerminal({ selection, hyperliquid, snapshotTime }: {
  selection: ReturnType<typeof workspaceSelection>; hyperliquid?: HyperliquidWorkspaceSnapshot | null; snapshotTime?: number;
}) {
  const router = useRouter(), searchId = useId();
  const [pending, transition] = useTransition(), [revision, setRevision] = useState(0);
  const [listMode, setListMode] = useState<"all" | "saved">("all"), [limit, setLimit] = useState(50);
  // On a phone the asset list is a pop-up beside the search field, not a block of the page.
  const [assetsOpen, setAssetsOpen] = useState(false);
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
  const coins = crypto.snapshot?.data.assets ?? [];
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
  const quote = asset ? stockData?.quotes[asset.beat_id] : undefined;
  const assessment = screen.data?.ranking.find(row => row.beat_id === asset?.beat_id && Date.parse(row.expires_at) > screen.now);
  const measurement = assessment?.market;
  const freshFeed = !!screen.data && Date.parse(screen.data.generated_at) <= screen.now && Date.parse(screen.data.valid_until) > screen.now;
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
  return <div className="tw-terminal" aria-busy={pending}>
    <div className="tw-command"><div className="tw-workspace-label"><span className="tw-live-dot" />{isStock ? "Stock" : "Crypto"} markets</div>
      <CatalogSearch key={`${selection.market}:${selection.query}`} id={searchId} market={selection.market} initialQuery={selection.query} onSelect={asset => choose(workspaceAssetHref(asset.beat_id))} marketCoins={isStock ? undefined : { coins, onSelect: id => choose(workspaceCoinHref(id)) }} />
      <button className="tw-assets-trigger" type="button" aria-expanded={assetsOpen} aria-controls="tw-asset-sheet"
        onClick={() => setAssetsOpen(value => !value)}>
        <ListFilter size={14} aria-hidden="true" /><span>Assets</span><small>{watch.saved.length ? `${watch.saved.length} saved` : ""}</small>
      </button>
      <button className="tw-refresh" type="button" aria-label="Refresh" onClick={refresh}><RefreshCw size={14} aria-hidden="true" /><span>Refresh</span></button>
    </div>
    {!!currentVenue?.perps.length && <CryptoPerps snapshot={currentVenue} />}
    {selection.unavailable && <p className="tw-selection-notice" role="status">That asset is unavailable. Search by its exact name or ticker.</p>}
    {asset && <PredictionEngineCard guidance={guidance} loading={screen.loading} failed={screen.failed} subject={asset.ticker}
      topSignal={!guidance ? topSignalGuidance && topEntry ? { href: workspaceAssetHref(topEntry.beat_id),
        label: `Top ${isStock ? "stock" : "crypto"} signal now: ${topSignalGuidance.subject} — ${topSignalGuidance.verdict}` }
        : topEntry?.report ? { href: workspaceAssetHref(topEntry.beat_id), label: `Top ${isStock ? "stock" : "crypto"} headline to verify: ${topEntry.ticker} — ${topEntry.report.title}` } : null : null} />}
    <MarketSpotlightPanel {...screen} asset={isStock ? "equity" : "crypto"} />
    <div className="tw-layout">
      {assetsOpen && <button className="tw-sheet-backdrop" type="button" tabIndex={-1} aria-label="Close asset list" onClick={() => setAssetsOpen(false)} />}
      <aside id="tw-asset-sheet" className="tw-watchlist" data-open={assetsOpen || undefined}
        aria-label={isStock ? "Stock watchlist" : "Crypto watchlist"}>
        <div className="tw-watchlist-tabs"><button type="button" className="tw-sheet-close" aria-label="Close asset list" onClick={() => setAssetsOpen(false)}><X size={14} aria-hidden="true" /></button><button type="button" aria-pressed={listMode === "all"} onClick={() => setListMode("all")}>All assets</button><button type="button" aria-pressed={listMode === "saved"} onClick={() => setListMode("saved")}><Star size={12} />Saved</button></div>
        <div className="tw-list-label"><span>ASSET</span><span>USD / CHANGE</span></div>
        <div className="tw-list" data-lenis-prevent>
          {isStock ? visibleStocks.map(item => {
            const price = stockPriceFor(stockData, item.beat_id);
            return <div className="tw-list-row" key={item.beat_id} data-selected={asset?.beat_id === item.beat_id}><button className="tw-star" type="button" onClick={() => watch.toggle(item.ticker)} aria-label={`${watch.saved.includes(item.ticker) ? "Unsave" : "Save"} ${item.ticker}`} aria-pressed={watch.saved.includes(item.ticker)}><Star size={12} fill={watch.saved.includes(item.ticker) ? "currentColor" : "none"} /></button><Link href={workspaceAssetHref(item.beat_id)} scroll={false} aria-current={asset?.beat_id === item.beat_id ? "page" : undefined}><span><strong>{item.ticker}</strong><small>{item.label}</small></span><span><b>{money(price?.price)}</b><Move value={price?.change_percent} /></span></Link></div>;
          }) : visibleCoins.map(item => <div className="tw-list-row" key={item.id} data-selected={coin?.id === item.id}><button className="tw-star" type="button" onClick={() => watch.toggle(item.id)} aria-label={`${watch.saved.includes(item.id) ? "Unsave" : "Save"} ${item.symbol}`} aria-pressed={watch.saved.includes(item.id)}><Star size={12} fill={watch.saved.includes(item.id) ? "currentColor" : "none"} /></button><Link href={workspaceCoinHref(item.id)} scroll={false} aria-current={coin?.id === item.id ? "page" : undefined}><span><strong>{item.symbol.toUpperCase()}</strong><small>{item.name}</small></span><span><b>{money(cryptoQuoteState(item, crypto.snapshot, crypto.now, crypto.failed) === "unavailable" ? null : item.price_usd)}</b><Move value={cryptoQuoteState(item, crypto.snapshot, crypto.now, crypto.failed) === "unavailable" || item.change_24h == null ? null : item.change_24h * 100} />{cryptoQuoteState(item, crypto.snapshot, crypto.now, crypto.failed) === "stale" && <small>Stale</small>}</span></Link></div>)}
          {listMode === "saved" && !(isStock ? visibleStocks : visibleCoins).length && <p className="tw-empty">Save assets with the star.</p>}
          {(isStock ? stocks.length : coins.length) > limit && listMode === "all" && <button className="tw-more-assets" type="button" onClick={() => setLimit(value => value + 50)}>More assets <ChevronDown size={12} /></button>}
        </div><div className="tw-watchlist-foot" role="status">{watch.notice ?? `${isStock ? stocks.length : coins.length} assets · Saved in this browser`}</div>
      </aside>
      <article ref={assetWindow} id="asset-window" tabIndex={-1} className="tw-asset-window" aria-label={`${focusedName} trader window`}>
        <header className="tw-asset-heading"><div className="tw-asset-monogram" aria-hidden="true">{symbol.slice(0, 2)}</div><div><div className="tw-asset-name"><h1>{focusedName}</h1><span>{symbol}</span><small>{isStock ? "US equity" : "Cryptocurrency"}</small></div><p>{isStock ? `Alpaca · ${stockData?.feed.toUpperCase() ?? "checking feed"}` : crypto.snapshot ? <a href="https://www.coingecko.com/" target="_blank" rel="noreferrer">Data provided by CoinGecko</a> : "Checking price source"} · USD · <span>{isStock ? price ? { trade: "Last trade", minute_close: "Minute close", daily_close: "Session close", midpoint: "Bid–ask midpoint" }[price.kind] : "Price unavailable" : "24h market snapshot"}</span></p></div><div className="tw-main-price"><strong>{money(currentPrice)}</strong><Move value={priceChange} /><small>{priceChange == null ? "Change unavailable" : isStock ? "vs prior close" : "past 24h"} · {traderTime(observed)}</small>{!isStock && cryptoState !== "fresh" && <small>{cryptoState === "stale" ? "Last available price · Stale" : asset && !selectedCoinId ? "No verified price identity · unmapped" : "Price unavailable"}</small>}{(isStock ? prices.stocks?.failed : crypto.failed) && <small>Refresh unavailable · last received quote</small>}</div>{asset && <ShareDiscovery key={asset.beat_id} asset={{ ...asset, asset: isStock ? "equity" : "crypto" }} />}<RecordedHistory coin={isStock ? undefined : coin} /></header>
        <details className="tw-numbers-details">
          <summary>Market numbers &amp; measurements<small>quotes, spread, volume, freshness</small></summary>
        <dl className="tw-market-stats">{isStock ? <>
          <Stat label="Bid / ask" value={quote?.symbol === symbol ? `${money(quote.bid)} / ${money(quote.ask)}` : "—"} note={quote ? traderTime(quote.observed_at) : "Two-sided quote unavailable"} />
          <Stat label="Spread" value={quote && quote.midpoint > 0 ? bps((quote.ask - quote.bid) / quote.midpoint * 10000) : bps(measurement?.spread_bps ?? undefined)} note="Observed bid–ask spread" />
          <Stat label="Relative move" value={change(measurement?.relative_return_percent)} note="vs SPY · measured window" />
          <Stat label="Measured move" value={change(measurement?.return_percent)} note={measurement ? measurement.scope.split(";")[0] : "Waiting for two timely observations"} />
          <Stat label="Attention" value={assessment ? assessment.finding.replaceAll("_", " ") : "No current finding"} note="Market and source-linked news · 10-minute batches" />
        </> : <>
          <Stat label="Market cap" value={coin?.market_cap_usd == null ? "—" : `$${compact(coin.market_cap_usd)}`} note={coin?.rank ? `Market rank #${coin.rank}` : "Rank unavailable"} />
          <Stat label="24h volume" value={coin?.volume_24h_usd == null ? "—" : `$${compact(coin.volume_24h_usd)}`} note="Provider-reported turnover" />
          <Stat label="24h change" value={change(priceChange)} note="Observed price movement" />
          <Stat label="Price coverage" value={cryptoState === "fresh" ? "Fresh" : cryptoState === "stale" ? "Stale" : "Unavailable"} note={crypto.snapshot ? cryptoCoverageLabel(crypto.snapshot) : "Checking catalog price coverage"} />
          <Stat label="Observation" value={traderTime(observed)} note="Timestamp from price provider" />
        </>}</dl>
        {isStock && <div className="tw-measurement-note"><span>{assessment?.what_changed ?? "New reporting and clearly labeled snapshot moves appear in Market attention."}</span><span>{measurement ? `Measured ${traderTime(measurement.observed_at)}` : "Market response not established"}</span></div>}
        </details>
        {asset && currentVenue && <RelatedHyperliquidContracts beatId={asset.beat_id} snapshot={currentVenue} />}
        {asset ? <TraderEvidencePanel key={asset.beat_id} asset={asset} revision={revision} /> : <div className="tw-empty">{selection.coinId && !crypto.snapshot ? "Loading this coin’s exact identity…" : "No exact news-catalog identity matches this coin. Prices remain visible; no other asset’s reporting or judgments are substituted."}</div>}
      </article>
    </div>
    <footer className="tw-statusbar"><span><i /> Source-linked market workspace</span><span>{asset?.beat_id ?? "Identity unresolved"}</span><span>Prices are observations · TypeSafe scores are semantic judgments</span></footer>
  </div>;
}
