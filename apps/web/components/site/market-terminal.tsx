"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useId, useMemo, useState, useTransition } from "react";
import { ArrowDownRight, ArrowRight, ArrowUpRight, Bell, Check, ChevronDown, CircleDot, Code2, Copy, Layers3, Radio, RefreshCw, Search, ShieldCheck, Star } from "lucide-react";
import { SEED_BEATS, STOCK_SCREENER_UNIVERSE, type CryptoMarketRow, type StockAlert } from "@rarebird/contracts";
import type { workspaceSelection } from "@/lib/workspace-selection";
import { terminalAlert } from "@/lib/market-terminal-data";
import { useWorkspaceWatchlist } from "@/lib/use-workspace-watchlist";
import { workspaceAssetHref, workspaceCoinHref, workspaceMarketHref, workspaceStockHref } from "@/lib/workspace-links";
import CatalogSearch from "./catalog-search";
import { AssetWorkspace, CoinWorkspace } from "./market-workspace";
import { useCryptoMarkets } from "./crypto-market-board";
import MarketDiscovery from "./market-discovery";
import StockScreener from "./stock-screener";
import StockSetupRecord from "./stock-setup-record";
import { useStockScreen } from "./use-stock-screen";
import { RAREBIRD_MCP_URL } from "./connection-details";
import type { LookupAsset } from "./landing-lookup-data";
import { stockPriceFor, useSignalPrices } from "./signal-prices";
import type { ResearchStockPrice } from "@rarebird/api";
import "./market-terminal.css";

type Selection = ReturnType<typeof workspaceSelection>;
const assets = new Map(SEED_BEATS.map(asset => [asset.beat_id, { ...asset, asset: asset.asset ?? "equity" } as LookupAsset]));
const stockAssets = new Map([...assets.values()].filter(asset => asset.asset === "equity").map(asset => [asset.ticker, asset]));
const featuredStocks = ["NVDA", "AAPL", "MSFT", "AMZN", "GOOGL", "TSLA"].flatMap(symbol => stockAssets.get(symbol) ?? []);
const percent = (bps: number) => `${bps >= 0 ? "+" : ""}${(bps / 100).toFixed(2)}%`;
const money = (value: number) => new Intl.NumberFormat("en-US", { style: "currency", currency: "USD", maximumSignificantDigits: 7 }).format(value);
const stamp = (value?: string | null) => value ? new Date(value).toLocaleString(undefined, { month: "short", day: "numeric", hour: "2-digit", minute: "2-digit", timeZoneName: "short" }) : "Not recorded";
const move = (value: number) => `${value > 0 ? "+" : ""}${value.toFixed(2)}%`;
const direction = (value: number | null) => value === null || value === 0 ? "flat" : value > 0 ? "up" : "down";

function PriceMove({ value }: { value: number | null }) {
  return <span className="mt-price-move" data-direction={direction(value)}>
    {value === null ? "—" : <>{value > 0 ? <ArrowUpRight size={14} aria-hidden="true" /> : value < 0 ? <ArrowDownRight size={14} aria-hidden="true" /> : null}{move(value)}</>}
  </span>;
}

function PriceTime({ price }: { price: ResearchStockPrice }) {
  return <time className="mt-price-time" dateTime={price.observed_at} title={`${price.kind.replaceAll("_", " ")} · ${stamp(price.observed_at)}`}>
    {new Date(price.observed_at).toLocaleDateString(undefined, { month: "short", day: "numeric" })}
  </time>;
}

/** Only plots the provider's recorded series. A missing series stays missing. */
function PriceHistory({ points, label, compact = false }: { points: number[]; label: string; compact?: boolean }) {
  const values = points.filter(Number.isFinite);
  if (values.length < 2 || values.length !== points.length) {
    return <span className="mt-no-history">{compact ? "—" : "7-day price history unavailable"}</span>;
  }
  const width = 600, height = compact ? 100 : 180;
  const low = Math.min(...values), high = Math.max(...values), range = high - low;
  const coordinates = values.map((value, index) => `${(5 + index / (values.length - 1) * (width - 10)).toFixed(1)},${(range ? height - 8 - (value - low) / range * (height - 16) : height / 2).toFixed(1)}`).join(" ");
  return <figure className={compact ? "mt-history mt-history-compact" : "mt-history"}>
    {!compact && <figcaption><span>7-day price history</span><span>USD · {money(low)}–{money(high)}</span></figcaption>}
    <svg viewBox={`0 0 ${width} ${height}`} preserveAspectRatio="none" role="img" aria-label={label}>
      {!compact && [0.25, 0.5, 0.75].map(part => <line key={part} x1="5" x2={width - 5} y1={height * part} y2={height * part} className="mt-history-grid" />)}
      <polyline points={coordinates} fill="none" stroke="currentColor" strokeWidth={compact ? 1.5 : 2} strokeLinecap="round" strokeLinejoin="round" vectorEffect="non-scaling-stroke" />
    </svg>
    {!compact && <div className="mt-history-range"><span>7 days ago</span><span>Latest available</span></div>}
  </figure>;
}

function CopyControl({ text, label }: { text: string; label: string }) {
  const [copied, setCopied] = useState(false), [failed, setFailed] = useState(false);
  useEffect(() => {
    if (!copied) return;
    const timer = setTimeout(() => setCopied(false), 2000);
    return () => clearTimeout(timer);
  }, [copied]);
  return <><button className="mt-button" type="button" onClick={async () => {
    try { await navigator.clipboard.writeText(text); setCopied(true); setFailed(false); }
    catch { setFailed(true); }
  }}>{copied ? <Check size={14} aria-hidden="true" /> : <Copy size={14} aria-hidden="true" />}{copied ? "Copied" : label}</button>
    {failed && <span role="status" className="mt-note">Copy unavailable. Select the text above.</span>}</>;
}

function SetupPreview({ alert, onInspect }: { alert: StockAlert; onInspect: (id: string) => void }) {
  return <button className="mt-setup-card" type="button" onClick={() => onInspect(alert.id)}>
    <span><strong>{alert.symbol}</strong><small>{alert.state.replaceAll("_", " ")}</small><ArrowUpRight size={16} aria-hidden="true" /></span>
    <p>{alert.reason}</p>
    <span className="mt-setup-numbers"><b>{percent(alert.latest.relative_return_bps)}</b> vs. SPY <i>·</i> {alert.latest.relative_volume.toFixed(1)}× volume</span>
    <small>Measurement valid until {stamp(alert.valid_until)}</small>
  </button>;
}

export default function MarketTerminal({ selection }: { selection: Selection }) {
  const router = useRouter(), searchId = useId(), marketListId = useId(), investigationId = useId();
  const [pending, transition] = useTransition();
  const { market, asset, coinId, query, unavailable } = selection;
  const isStock = market === "equity";
  const screen = useStockScreen(isStock);
  const crypto = useCryptoMarkets(!isStock);
  const { feed, now, error, stale, loading } = screen;
  const readHold = error || stale;
  const [filter, setFilter] = useState<"all" | "setups" | "saved">("all");
  const [listSearch, setListSearch] = useState("");
  const [limit, setLimit] = useState(60);
  const { saved, notice: saveNotice, toggle: toggleSaved } = useWorkspaceWatchlist(market);
  const [recordId, setRecordId] = useState<string | null>(null);
  const [recordOpen, setRecordOpen] = useState(false);
  useEffect(() => {
    setFilter("all"); setListSearch(""); setLimit(60); setRecordId(null);
  }, [market]);
  function open(href: string) { setRecordId(null); transition(() => router.push(href, { scroll: false })); }
  useEffect(() => {
    if (pending || !window.matchMedia("(max-width: 760px)").matches) return;
    if (selection.asset || selection.coinId) document.querySelector(".mt-investigation")?.scrollIntoView({ behavior: "instant", block: "start" });
  }, [selection.asset?.beat_id, selection.coinId, pending]);

  const rows = useMemo(() => new Map(feed?.coverage.map(row => [row.symbol, row])), [feed]);
  const universe = feed?.universe ?? STOCK_SCREENER_UNIVERSE;
  const alerts = feed ? Array.from(new Map([...feed.recent, ...feed.active].map(alert => [alert.id, alert])).values()).map(alert => terminalAlert(alert, feed, now, readHold)) : [];
  const active = feed ? feed.active.map(alert => terminalAlert(alert, feed, now, readHold)).filter(alert => alert.state === "active") : [];
  const activeSymbols = new Set(active.map(alert => alert.symbol));
  const selectedRecord = alerts.find(alert => alert.id === recordId && (!asset || alert.beat_id === asset.beat_id));
  const focusedAsset = asset ?? (selectedRecord ? assets.get(selectedRecord.beat_id) : undefined);
  const selectedAlert = selectedRecord ?? alerts.find(alert => alert.beat_id === focusedAsset?.beat_id);
  const selectedRow = focusedAsset && isStock && !readHold ? rows.get(focusedAsset.ticker) : undefined;
  const coins = crypto.snapshot?.data.assets ?? [];
  const filteredStocks = universe.filter(stock => `${stock.symbol} ${stock.label}`.toLowerCase().includes(listSearch.toLowerCase()) && (filter !== "setups" || activeSymbols.has(stock.symbol)) && (filter !== "saved" || saved.includes(stock.symbol)));
  const filteredCoins = coins.filter(coin => `${coin.symbol} ${coin.name}`.toLowerCase().includes(listSearch.toLowerCase()) && (filter !== "saved" || saved.includes(coin.id)));
  const priceAssets = isStock ? [...featuredStocks, ...filteredStocks.slice(0, limit).flatMap(stock => stockAssets.get(stock.symbol) ?? [])] : [];
  const stockPrices = useSignalPrices(priceAssets);
  const priceData = stockPrices.stocks?.data;
  function refreshMarket() {
    if (isStock) { screen.refresh(); stockPrices.refresh(); }
    else crypto.refresh();
  }
  const counts = !readHold ? feed?.coverage_counts : undefined;
  const status = loading ? "Checking source" : error ? "Read unavailable" : stale ? "Scan is stale" : ({ monitoring: "Monitoring", market_closed: "Latest session", not_configured: "Feed not connected", warming_up: "Warming up", data_hold: "Data hold", unavailable: "Unavailable" })[feed?.status ?? "unavailable"];
  const cryptoFresh = !crypto.failed && crypto.snapshot?.freshness.status === "fresh" && crypto.now - Date.parse(crypto.snapshot.fetched_at) < 600000;
  const cryptoStatus = crypto.failed ? "Refresh unavailable" : !crypto.snapshot ? crypto.loading ? "Checking source" : "Prices unavailable" : cryptoFresh ? "Source current" : "Prices delayed";
  const coinCurrent = (coin: CryptoMarketRow) => {
    const age = crypto.now - Date.parse(coin.observed_at ?? "");
    return cryptoFresh && age >= -60000 && age <= 600000;
  };
  const selectedCoin = coins.find(coin => coin.id === coinId || (asset?.asset === "crypto" && coin.symbol.toUpperCase() === asset.ticker && coin.name.toLowerCase() === asset.label.toLowerCase()));
  const overviewCoin = coins.find(coin => coin.id === "bitcoin") ?? coins.find(coin => coin.sparkline_7d?.length > 1);
  const selectionName = focusedAsset?.ticker ?? selectedCoin?.symbol.toUpperCase();
  const focused = Boolean(asset || coinId || selectedRecord);
  const shown = isStock ? filteredStocks.length : filteredCoins.length;
  const hasStockPrices = featuredStocks.some(stock => stockPriceFor(priceData, stock.beat_id));
  const showRibbon = !focused && (isStock ? hasStockPrices : coins.length > 0);
  const payload = selectedAlert ? { id: selectedAlert.id, symbol: selectedAlert.symbol, state: selectedAlert.state, version: selectedAlert.version, reason: selectedAlert.reason, valid_until: selectedAlert.valid_until, expires_at: selectedAlert.expires_at, evidence: selectedAlert.evidence }
    : { market, asset: asset?.beat_id ?? coinId ?? null, status: isStock ? status : cryptoStatus,
      source: isStock ? feed?.source ?? null : crypto.snapshot ? { provider: crypto.snapshot.source, fetched_at: crypto.snapshot.fetched_at, freshness: crypto.snapshot.freshness.status } : null,
      screening: isStock && selectedRow ? { state: selectedRow.state, reason: selectedRow.reason, baseline: selectedRow.baseline ?? null } : null,
      measurement: isStock ? selectedRow?.metrics ?? null : selectedCoin ? { price_usd: selectedCoin.price_usd, change_24h: selectedCoin.change_24h, observed_at: selectedCoin.observed_at } : null,
      setup: null };

  return <div className="mt-terminal" aria-busy={pending}>
    <header className="mt-intro">
      <div><span className="mt-kicker"><Radio size={14} aria-hidden="true" /> THE MARKET WORKSPACE</span>
        <h1>{isStock ? "Stocks, with context." : "Crypto, with context."}</h1>
        <p>The price, the reporting and the evidence. One place to investigate.</p>
      </div>
      <Link className="mt-agent-link" href="/docs/quickstart"><Code2 size={16} aria-hidden="true" /> Connect your agent <ArrowUpRight size={16} aria-hidden="true" /></Link>
    </header>

    <div className="mt-command">
      <CatalogSearch key={`${market}:${query}`} id={searchId} market={market} initialQuery={query} onSelect={item => open(workspaceAssetHref(item.beat_id))} marketCoins={!isStock ? { coins, onSelect: id => open(workspaceCoinHref(id)) } : undefined} />
      <button type="button" className="mt-button" onClick={refreshMarket}><RefreshCw size={15} aria-hidden="true" />Refresh market</button>
      <nav className="mt-mobile-jumps" aria-label="Workspace sections"><a href={`#${marketListId}`}>Assets</a><a href={`#${investigationId}`}>{focused ? "Asset detail" : "Reporting"}</a></nav>
    </div>
    {unavailable && <p className="mt-notice" role="status">That asset could not be resolved. Search by its name or ticker.</p>}

    <section className="mt-health" aria-label="Market and service status" tabIndex={0}
      aria-description="On small screens, scroll or use the left and right arrow keys for all coverage details."
      onKeyDown={event => {
        if (event.target !== event.currentTarget || event.altKey || event.ctrlKey || event.metaKey || event.shiftKey) return;
        const direction = event.key === "ArrowRight" ? 1 : event.key === "ArrowLeft" ? -1 : 0;
        const panel = event.currentTarget;
        if (direction && panel.scrollWidth > panel.clientWidth) {
          event.preventDefault();
          const step = panel.firstElementChild?.getBoundingClientRect().width ?? panel.clientWidth;
          panel.scrollBy({ left: direction * step, behavior: "auto" });
        }
      }}>
      <div><span><CircleDot size={14} aria-hidden="true" /> {isStock ? "Stock prices" : "Price source"}</span>
        <strong>{isStock ? priceData ? stockPrices.stocks?.failed ? "Last received prices" : "Latest prices" : stockPrices.stocks?.failed ? "Refresh unavailable" : "Checking prices" : cryptoStatus}</strong>
        <small>{isStock ? `Alpaca · ${priceData?.feed.toUpperCase() ?? "coverage pending"}` : crypto.snapshot?.source ?? "Checking market provider"}</small>
      </div>
      <div><span><Layers3 size={14} aria-hidden="true" /> {isStock ? "Stock universe" : "Market snapshot"}</span>
        <strong>{isStock ? universe.length : coins.length || "—"}<em>{isStock ? "securities" : "coins"}</em></strong>
        <small>{isStock ? "Catalog US equities · SPY benchmark" : crypto.snapshot ? crypto.snapshot.data.coverage === "market_cap_ranked" ? "Ranked market-cap coverage" : "Tracked basket · ranks unavailable" : "Waiting for source coverage"}</small>
      </div>
      <div><span><ShieldCheck size={14} aria-hidden="true" /> {isStock ? "Screen coverage" : "Price measurement"}</span>
        <strong>{isStock ? counts?.screened ?? "—" : "24h"}<em>{isStock ? "screened" : "change"}</em></strong>
        <small>{isStock ? counts ? `${counts.warming_up} warming · ${counts.held} held` : "Waiting for current coverage" : "Observed moves, not predictions"}</small>
      </div>
      <div><span><Bell size={14} aria-hidden="true" /> {isStock ? "Active setups" : "News catalog"}</span>
        <strong>{isStock ? loading ? "—" : active.length : "502"}<em>{isStock ? "current" : "assets"}</em></strong>
        <small>{isStock ? status : "Separate from price coverage"}</small>
      </div>
    </section>

    <div className="mt-workbench" data-focused={focused}>
      <section className="mt-universe" id={marketListId} aria-label={isStock ? "Stock market list" : "Crypto market list"}>
        <div className="mt-panel-heading"><h2>{isStock ? "Stocks" : "Crypto"}<span>{isStock ? universe.length : coins.length}</span></h2><span className="mt-note">USD</span></div>
        <div className="mt-list-controls">
          <div className="mt-list-tabs" role="group" aria-label="Filter market list">{([['all', 'All assets'], ...(isStock ? [['setups', 'Setups']] : []), ['saved', 'Saved']] as Array<[typeof filter, string]>).map(([id, name]) => <button key={id} type="button" aria-pressed={filter === id} onClick={() => { setFilter(id); setLimit(60); }}>{name}{id === "setups" && <span>{active.length}</span>}</button>)}</div>
          <label className="mt-list-search"><Search size={15} aria-hidden="true" /><input aria-label="Filter market list" type="search" placeholder="Filter…" value={listSearch} onChange={event => { setListSearch(event.target.value); setLimit(60); }} /></label>
        </div>
        {focused && <Link className="mt-overview-link" href={workspaceMarketHref(market)} scroll={false}><Layers3 size={15} aria-hidden="true" />Market overview<ArrowRight size={14} aria-hidden="true" /></Link>}
        <div className="mt-list-column-label"><span>Asset</span><span>{isStock ? "Price / change" : "Price / 24h"}</span></div>
        <div className="mt-market-list" data-lenis-prevent>
          {isStock ? filteredStocks.slice(0, limit).map(stock => {
            const priceAsset = stockAssets.get(stock.symbol);
            const price = priceAsset ? stockPriceFor(priceData, priceAsset.beat_id) : undefined;
            return <div className="mt-market-row" key={stock.symbol} data-selected={asset?.ticker === stock.symbol}>
              <button className="mt-save" type="button" aria-label={`${saved.includes(stock.symbol) ? "Unsave" : "Save"} ${stock.symbol}`} aria-pressed={saved.includes(stock.symbol)} onClick={() => toggleSaved(stock.symbol)}><Star size={15} aria-hidden="true" /></button>
              <Link href={workspaceStockHref(stock.symbol, stock.beat_id)} scroll={false} aria-current={asset?.ticker === stock.symbol ? "true" : undefined}>
                <span className="mt-row-identity"><strong>{stock.symbol}</strong><small>{stock.label}</small></span>
                <span className="mt-row-quote"><b>{price ? money(price.price) : "—"}</b><PriceMove value={price?.change_percent ?? null} />{price ? <PriceTime price={price} /> : <small>{stockPrices.stocks ? "Unavailable" : "Checking…"}</small>}</span>
              </Link>
            </div>;
          }) : filteredCoins.slice(0, limit).map(coin => <div className="mt-market-row" key={coin.id} data-selected={selectedCoin?.id === coin.id}>
            <button className="mt-save" type="button" aria-label={`${saved.includes(coin.id) ? "Unsave" : "Save"} ${coin.symbol.toUpperCase()}`} aria-pressed={saved.includes(coin.id)} onClick={() => toggleSaved(coin.id)}><Star size={15} aria-hidden="true" /></button>
            <Link href={workspaceCoinHref(coin.id)} scroll={false} aria-current={selectedCoin?.id === coin.id ? "true" : undefined}>
              <span className="mt-row-identity"><strong>{coin.symbol.toUpperCase()}</strong><small>{coin.name}</small></span>
              <span className="mt-row-history"><PriceHistory points={coin.sparkline_7d ?? []} label={`${coin.name} · 7-day price history`} compact /></span>
              <span className="mt-row-quote"><b>{coin.price_usd === null ? "—" : money(coin.price_usd)}</b><PriceMove value={coin.change_24h === null ? null : coin.change_24h * 100} />{!coinCurrent(coin) && <small>Last snapshot</small>}</span>
            </Link>
          </div>)}
          {!shown && <p className="mt-list-empty" role="status">{filter === "saved" ? "Save assets with the star to build your own list." : filter === "setups" ? "No active setups. Held and expired records stay in the history below." : !isStock && !crypto.snapshot ? crypto.loading ? "Checking market prices…" : "Market prices unavailable. Use refresh to try again." : "No matching assets."}</p>}
          {shown > limit && <button className="mt-load-more" type="button" onClick={() => setLimit(value => value + 60)}>Show more · {Math.min(limit, shown)} of {shown}<ChevronDown size={14} aria-hidden="true" /></button>}
        </div>
        <p className="mt-list-foot" role={saveNotice ? "status" : undefined}>{saveNotice ?? "Saved assets stay in this browser."}{!isStock && " Charts show 7-day history when available."}</p>
      </section>

      <section className="mt-investigation" id={investigationId} aria-label="Market investigation" aria-live="polite">
        <div className="mt-panel-heading"><h2>{selectionName ?? (isStock ? "Reporting & setups" : "Market context")}</h2><span className="mt-note">{focused ? "Asset detail" : "Original sources"}</span></div>
        <div className="mt-investigation-content">
          {selectedRecord ? <StockSetupRecord key={selectedRecord.id} alert={selectedRecord} revision={feed?.generated_at ?? ""} onClose={() => setRecordId(null)} />
            : asset ? <AssetWorkspace key={asset.beat_id} asset={asset} coin={selectedCoin} crypto={crypto} />
            : coinId ? <CoinWorkspace key={coinId} id={coinId} crypto={crypto} />
            : <>
              {isStock ? <section className="mt-current-setups" aria-label="Current setups">
                <div className="mt-section-heading"><h3>Current setups</h3><span>{active.length} active</span></div>
                {active.length ? active.slice(0, 4).map(alert => <SetupPreview key={alert.id} alert={alert} onInspect={setRecordId} />)
                  : <div className="mt-no-setup"><ShieldCheck size={20} aria-hidden="true" /><div><strong>{loading ? "Checking the latest scan" : "No active setups to review"}</strong><p>{error ? "The last scan could not be read. Prices and reporting have independent coverage." : stale ? "Waiting for a current scan before showing actionable setups." : feed?.status === "market_closed" ? "New setups appear when fresh measurements meet the screening checks." : feed?.message ?? "A price move alone is not a qualifying setup."}</p></div></div>}
              </section> : overviewCoin && <section className="mt-overview-chart" aria-label={`${overviewCoin.name} market history`}>
                <div className="mt-section-heading"><Link href={workspaceCoinHref(overviewCoin.id)} scroll={false}><span className="mt-kicker">MARKET IN FOCUS</span><h3>{overviewCoin.name}<ArrowUpRight size={16} aria-hidden="true" /></h3></Link><div><strong>{overviewCoin.price_usd === null ? "—" : money(overviewCoin.price_usd)}</strong><PriceMove value={overviewCoin.change_24h === null ? null : overviewCoin.change_24h * 100} /></div></div>
                <PriceHistory points={overviewCoin.sparkline_7d ?? []} label={`${overviewCoin.name} · 7-day price history in USD`} />
                <p className="mt-note">{crypto.snapshot?.source} · {coinCurrent(overviewCoin) ? "Observed" : "Last observation"} {stamp(overviewCoin.observed_at)} · Change is over 24h</p>
              </section>}
              <MarketDiscovery key={market} market={market} id="news" />
              {isStock && <details className="mt-coverage-details"><summary>Screening coverage<ChevronDown size={16} aria-hidden="true" /></summary><section className="mt-coverage-field" aria-label="Screen coverage map">
                <div><strong>Across the universe</strong><span>{counts ? `${counts.screened} screened / ${universe.length} stocks` : status}</span></div>
                <div className="mt-field" aria-hidden="true">{universe.map(stock => <i key={stock.symbol} data-state={!readHold ? rows.get(stock.symbol)?.state : undefined} />)}</div>
                <p>One square per stock. <span className="mt-field-key" /> Screened <span className="mt-field-key is-setup" /> Setup <span className="mt-field-key is-held" /> Held or awaiting data</p>
              </section></details>}
              <p className="mt-investigation-hint">Select an asset for its price, grouped reporting and research tools. News and market measurements can be available independently.</p>
            </>}
        </div>
      </section>
    </div>

    {isStock && <p className="mt-price-source">Alpaca · {priceData?.feed.toUpperCase() ?? "IEX / SIP"} · Latest available prices · Change vs prior close{stockPrices.stocks?.failed && " · Refresh unavailable"}{priceData?.coverage && <span>{priceData.coverage}</span>}</p>}
    <div className="mt-workbench-foot"><span>{isStock ? `Last stock scan · ${stamp(feed?.source.last_scan_at)}` : `Market snapshot · ${stamp(crypto.snapshot?.fetched_at)}`}</span><span>Source-linked. Timestamped. No trade execution.</span></div>

    {showRibbon && <details className="mt-featured-quotes">
      <summary><span><Layers3 size={18} aria-hidden="true" /><span>{isStock ? "Featured stock prices" : "Featured crypto prices"}<small>A quick view of six assets from the current snapshot</small></span></span><ChevronDown size={18} aria-hidden="true" /></summary>
      <section className="mt-price-ribbon" aria-label={isStock ? "Featured stock prices" : "Featured crypto prices"}>
        {isStock ? featuredStocks.map(stock => {
          const price = stockPriceFor(priceData, stock.beat_id);
          return <Link className="mt-price-card" key={stock.beat_id} href={workspaceAssetHref(stock.beat_id)} scroll={false}>
            <span className="mt-price-card-top"><strong>{stock.ticker}</strong><ArrowUpRight size={14} aria-hidden="true" /></span>
            <span className="mt-price-card-name">{stock.label}</span>
            <b>{price ? money(price.price) : "—"}</b><PriceMove value={price?.change_percent ?? null} />
            <small>{price ? <>{price.kind === "midpoint" ? "Midpoint" : "Last price"} · <PriceTime price={price} /></> : "Price unavailable"}</small>
          </Link>;
        }) : coins.slice(0, 6).map(coin => <Link className="mt-price-card" key={coin.id} href={workspaceCoinHref(coin.id)} scroll={false}>
          <span className="mt-price-card-top"><strong>{coin.symbol.toUpperCase()}</strong><ArrowUpRight size={14} aria-hidden="true" /></span>
          <span className="mt-price-card-name">{coin.name}</span>
          <b>{coin.price_usd === null ? "—" : money(coin.price_usd)}</b><PriceMove value={coin.change_24h === null ? null : coin.change_24h * 100} />
          <small>24h change{!coinCurrent(coin) && " · Last snapshot"}</small>
        </Link>)}
      </section>
    </details>}

    <details className="mt-agent-pane">
      <summary><span><Code2 size={18} aria-hidden="true" /><span>Agent evidence & delivery<small>{selectionName ? `${selectionName} · ` : ""}Inspect the same public state through MCP or REST</small></span></span><ChevronDown size={18} aria-hidden="true" /></summary>
      <div className="mt-agent-content">
        <section className="mt-agent-title"><span className="mt-kicker">{selectionName ?? (isStock ? "STOCK WORKSPACE" : "CRYPTO WORKSPACE")}</span><h3>{selectedAlert ? "Follow the setup." : "Evidence before an alert."}</h3>
          <p>{selectedAlert ? selectedAlert.reason : isStock ? (feed?.status === "market_closed" ? undefined : selectedRow?.reason) ?? "Select a stock to inspect its screening state alongside the original reporting." : "Crypto prices and news have separate coverage. The US-equity setup detector does not run on coins."}</p>
          {selectedAlert && <><div className="mt-record-state"><span>Setup state</span><strong>{selectedAlert.state.replaceAll("_", " ")}</strong></div><dl className="mt-agent-facts"><div><dt>Measurement valid until</dt><dd>{stamp(selectedAlert.valid_until)}</dd></div><div><dt>Lifetime ends</dt><dd>{stamp(selectedAlert.expires_at)}</dd></div><div><dt>Version</dt><dd>{selectedAlert.version}</dd></div></dl><button className="mt-button mt-button-primary" type="button" onClick={() => { setRecordId(selectedAlert.id); document.getElementById(investigationId)?.scrollIntoView({ block: "start" }); }}>Open lifecycle record<ArrowRight size={14} aria-hidden="true" /></button></>}
        </section>
        {isStock && <section className="mt-agent-section"><h4><ShieldCheck size={16} aria-hidden="true" /> Screening checks</h4><dl className="mt-agent-facts"><div><dt>Relative move</dt><dd>{selectedRow?.metrics ? percent(selectedRow.metrics.relative_return_bps) : "Not measured"}</dd></div><div><dt>Relative volume</dt><dd>{selectedRow?.metrics ? `${selectedRow.metrics.relative_volume.toFixed(1)}×` : "Not measured"}</dd></div><div><dt>Observed spread</dt><dd>{selectedRow?.metrics ? `${selectedRow.metrics.spread_bps.toFixed(1)} bp` : "Not measured"}</dd></div><div><dt>Baseline</dt><dd>{selectedRow?.baseline ? `${selectedRow.baseline.contiguous_minutes} / ${selectedRow.baseline.required_minutes} min` : "Not available"}</dd></div></dl>{selectedRow?.metrics && <p className="mt-note">Measured {stamp(selectedRow.metrics.measured_at)}. A measured hold is not an active setup.</p>}
          <h4><Bell size={16} aria-hidden="true" /> Notification delivery</h4><strong>{error || !feed ? "Delivery status unavailable" : feed.delivery.configured ? "Webhook configured" : "Webhook not configured"}</strong><p>{feed?.delivery.configured ? `${feed.delivery.delivered} acknowledged · ${feed.delivery.pending} pending · ${feed.delivery.failed} failed` : "MCP reads are available. Automatic notifications need a configured signed webhook."}</p>
        </section>}
        <section className="mt-agent-connect"><h4>Give your agent the same view.</h4><code>{RAREBIRD_MCP_URL}</code><CopyControl text={RAREBIRD_MCP_URL} label="Copy MCP URL" /><Link className="mt-text-link" href="/docs/quickstart">Connection guide<ArrowUpRight size={14} aria-hidden="true" /></Link></section>
        <details className="mt-payload"><summary><Code2 size={16} aria-hidden="true" /> Inspect current payload <ChevronDown size={15} aria-hidden="true" /></summary><pre>{JSON.stringify(payload, null, 2)}</pre><p className="mt-note">Selected public fields from this view. Full responses, events and cursors are available through the API.</p><CopyControl text={JSON.stringify(payload, null, 2)} label="Copy JSON" /></details>
      </div>
    </details>
    {isStock && <details className="mt-record-drawer" id="market-record" onToggle={event => setRecordOpen(event.currentTarget.open)}><summary><span><ShieldCheck size={18} aria-hidden="true" /><span>Setup history & performance<small>Retained setups, lifecycle changes and observed outcomes</small></span></span><ChevronDown size={18} aria-hidden="true" /></summary><div>{recordOpen && <StockScreener snapshot={screen} embedded />}</div></details>}
  </div>;
}
