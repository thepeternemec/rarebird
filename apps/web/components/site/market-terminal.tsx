"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useId, useMemo, useState, useTransition } from "react";
import { ArrowDownRight, ArrowRight, ArrowUpRight, Bell, Check, ChevronDown, CircleDot, Code2, Copy, Layers3, Network, Radio, RefreshCw, Search, ShieldCheck, Star } from "lucide-react";
import { SEED_BEATS, STOCK_SCREENER_UNIVERSE, type StockAlert } from "@rarebird/contracts";
import type { workspaceSelection } from "@/lib/workspace-selection";
import { terminalAlert, terminalPrediction, terminalWorker } from "@/lib/market-terminal-data";
import { workspaceAssetHref, workspaceCoinHref, workspaceMarketHref, workspaceStockHref } from "@/lib/workspace-links";
import CatalogSearch from "./catalog-search";
import { AssetWorkspace, CoinWorkspace } from "./market-workspace";
import { useCryptoMarkets } from "./crypto-market-board";
import MarketDiscovery from "./market-discovery";
import { ForecastWorkspace } from "./market-briefing";
import StockScreener from "./stock-screener";
import StockSetupRecord from "./stock-setup-record";
import { useStockScreen } from "./use-stock-screen";
import { RAREBIRD_MCP_URL } from "./connection-details";
import type { LookupAsset } from "./landing-lookup-data";
import { stockPriceFor, useSignalPrices } from "./signal-prices";
import type { ResearchStockPrice } from "@rarebird/api";
import "./market-terminal.css";

type Selection = ReturnType<typeof workspaceSelection>;
const assets = new Map(SEED_BEATS.map(a => [a.beat_id, { ...a, asset: a.asset ?? "equity" } as LookupAsset]));
const stockAssets = new Map([...assets.values()].filter(asset => asset.asset === "equity").map(asset => [asset.ticker, asset]));
const featuredStocks = ["NVDA", "AAPL", "MSFT", "AMZN", "GOOGL", "TSLA"].flatMap(symbol => stockAssets.get(symbol) ?? []);
const percent = (bps: number) => `${bps >= 0 ? "+" : ""}${(bps / 100).toFixed(2)}%`;
const money = (n: number) => new Intl.NumberFormat("en-US", { style: "currency", currency: "USD", maximumSignificantDigits: 6 }).format(n);
const stamp = (value?: string | null) => value ? new Date(value).toLocaleString(undefined, { month: "short", day: "numeric", hour: "2-digit", minute: "2-digit", timeZoneName: "short" }) : "Not recorded";
const move = (value: number) => `${value > 0 ? "+" : ""}${value.toFixed(2)}%`;
const direction = (value: number | null) => value === null || value === 0 ? "flat" : value > 0 ? "up" : "down";

function PriceMove({ value }: { value: number | null }) {
  return <span className="mt-price-move" data-direction={direction(value)}>{value === null ? "—" : <>{value > 0 ? <ArrowUpRight size={12} /> : value < 0 ? <ArrowDownRight size={12} /> : null}{move(value)}</>}</span>;
}
function PriceTime({ price }: { price: ResearchStockPrice }) {
  return <time className="mt-price-time" dateTime={price.observed_at} title={`${price.kind.replaceAll("_", " ")} · ${stamp(price.observed_at)}`}>{new Date(price.observed_at).toLocaleDateString(undefined, { month: "short", day: "numeric" })}</time>;
}

function CopyControl({ text, label }: { text: string; label: string }) {
  const [copied, setCopied] = useState(false), [failed, setFailed] = useState(false);
  useEffect(() => { if (!copied) return; const t = setTimeout(() => setCopied(false), 2000); return () => clearTimeout(t); }, [copied]);
  return <><button className="mt-button" type="button" onClick={async () => {
    try { await navigator.clipboard.writeText(text); setCopied(true); setFailed(false); } catch { setFailed(true); }
  }}>{copied ? <Check size={14} /> : <Copy size={14} />}{copied ? "Copied" : label}</button>{failed && <span role="status" className="mt-note">Copy unavailable. Select the text above.</span>}</>;
}

function SetupPreview({ alert, onInspect }: { alert: StockAlert; onInspect: (id: string) => void }) {
  return <button className="mt-setup-card" type="button" onClick={() => onInspect(alert.id)}>
    <span><strong>{alert.symbol}</strong><small>{alert.state.replaceAll("_", " ")}</small><ArrowUpRight size={14} /></span>
    <p>{alert.reason}</p><span className="mt-setup-numbers"><b>{percent(alert.latest.relative_return_bps)}</b> vs. SPY <i>·</i> {alert.latest.relative_volume.toFixed(1)}× volume</span>
    <small>Measurement valid until {stamp(alert.valid_until)}</small>
  </button>;
}

export default function MarketTerminal({ selection }: { selection: Selection }) {
  const router = useRouter(), searchId = useId();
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
  const [saved, setSaved] = useState<string[]>([]), [saveError, setSaveError] = useState(false);
  const [recordId, setRecordId] = useState<string | null>(null);
  const [recordOpen, setRecordOpen] = useState(false);
  const savedKey = `rarebird:workspace-watchlist:${market}`;
  useEffect(() => {
    try { const data: unknown = JSON.parse(localStorage.getItem(savedKey) ?? "[]"); setSaved(Array.isArray(data) ? data.filter((x): x is string => typeof x === "string") : []); }
    catch { setSaved([]); setSaveError(true); }
    setFilter("all"); setListSearch(""); setLimit(60); setRecordId(null);
  }, [savedKey]);
  function toggleSaved(id: string) {
    const next = saved.includes(id) ? saved.filter(x => x !== id) : [...saved, id];
    setSaved(next);
    try { localStorage.setItem(savedKey, JSON.stringify(next)); setSaveError(false); } catch { setSaveError(true); }
  }
  function open(href: string) { setRecordId(null); transition(() => router.push(href, { scroll: false })); }
  useEffect(() => { if (pending || !window.matchMedia("(max-width: 760px)").matches) return; if (selection.asset || selection.coinId) document.querySelector(".mt-investigation")?.scrollIntoView({ behavior: "smooth", block: "start" }); }, [selection.asset?.beat_id, selection.coinId, pending]);
  const rows = useMemo(() => new Map(feed?.coverage.map(row => [row.symbol, row])), [feed]);
  const universe = feed?.universe ?? STOCK_SCREENER_UNIVERSE;
  const alerts = feed ? Array.from(new Map([...feed.recent, ...feed.active].map(a => [a.id, a])).values()).map(a => terminalAlert(a, feed, now, readHold)) : [];
  const active = feed ? feed.active.map(a => terminalAlert(a, feed, now, readHold)).filter(a => a.state === "active") : [];
  const activeSymbols = new Set(active.map(a => a.symbol));
  const selectedRecord = alerts.find(a => a.id === recordId && (!asset || a.beat_id === asset.beat_id));
  const focusedAsset = asset ?? (selectedRecord ? assets.get(selectedRecord.beat_id) : undefined);
  const selectedAlert = selectedRecord ?? alerts.find(a => a.beat_id === focusedAsset?.beat_id);
  const prediction = terminalPrediction(selectedAlert, now);
  const selectedRow = focusedAsset && isStock && !readHold ? rows.get(focusedAsset.ticker) : undefined;
  const coins = crypto.snapshot?.data.assets ?? [];
  const filteredStocks = universe.filter(s => `${s.symbol} ${s.label}`.toLowerCase().includes(listSearch.toLowerCase()) && (filter !== "setups" || activeSymbols.has(s.symbol)) && (filter !== "saved" || saved.includes(s.symbol)));
  const filteredCoins = coins.filter(c => `${c.symbol} ${c.name}`.toLowerCase().includes(listSearch.toLowerCase()) && (filter !== "saved" || saved.includes(c.id)));
  const priceAssets = isStock ? [...featuredStocks, ...filteredStocks.slice(0, limit).flatMap(stock => stockAssets.get(stock.symbol) ?? [])] : [];
  const stockPrices = useSignalPrices(priceAssets);
  const priceData = stockPrices.stocks?.data;
  function refreshMarket() { if (isStock) { screen.refresh(); stockPrices.refresh(); } else crypto.refresh(); }
  const counts = !readHold ? feed?.coverage_counts : undefined;
  const status = loading ? "Checking source" : error ? "Read unavailable" : stale ? "Scan is stale" : ({ monitoring: "Monitoring", market_closed: "Latest session", not_configured: "Feed not connected", warming_up: "Warming up", data_hold: "Data hold", unavailable: "Unavailable" })[feed?.status ?? "unavailable"];
  const cryptoFresh = !crypto.failed && crypto.snapshot?.freshness.status === "fresh" && crypto.now - Date.parse(crypto.snapshot.fetched_at) < 600000;
  const cryptoStatus = crypto.failed ? "Refresh unavailable" : !crypto.snapshot ? crypto.loading ? "Checking source" : "Prices unavailable" : cryptoFresh ? "Source current" : "Prices delayed";
  const selectedCoin = coins.find(c => c.id === coinId || (asset?.asset === "crypto" && c.symbol.toUpperCase() === asset.ticker && c.name.toLowerCase() === asset.label.toLowerCase()));
  const selectionName = focusedAsset?.ticker ?? selectedCoin?.symbol.toUpperCase();
  const shown = isStock ? filteredStocks.length : filteredCoins.length;
  const payload = selectedAlert ? { id: selectedAlert.id, symbol: selectedAlert.symbol, state: selectedAlert.state, version: selectedAlert.version, reason: selectedAlert.reason, valid_until: selectedAlert.valid_until, expires_at: selectedAlert.expires_at, prediction: prediction ?? null, evidence: selectedAlert.evidence }
    : { market, asset: asset?.beat_id ?? coinId ?? null, status: isStock ? status : cryptoStatus,
      source: isStock ? feed?.source ?? null : crypto.snapshot ? { provider: crypto.snapshot.source, fetched_at: crypto.snapshot.fetched_at, freshness: crypto.snapshot.freshness.status } : null,
      screening: isStock && selectedRow ? { state: selectedRow.state, reason: selectedRow.reason, baseline: selectedRow.baseline ?? null } : null,
      measurement: isStock ? selectedRow?.metrics ?? null : selectedCoin ? { price_usd: selectedCoin.price_usd, change_24h: selectedCoin.change_24h, observed_at: selectedCoin.observed_at } : null,
      setup: null, prediction: null };

  return <div className="mt-terminal" aria-busy={pending}>
    <header className="mt-intro"><div><span className="mt-kicker"><Radio size={13} /> THE RAREBIRD MARKET DESK</span><h1>{isStock ? <>A sharper view.<br /><span>The price. The story.</span></> : <>Follow the market.<br /><span>Find your next question.</span></>}</h1><p>Prices, original reporting and the evidence behind the move.</p></div><Link className="mt-agent-link" href="/docs/quickstart"><Code2 size={15} /> Built for your agent <ArrowUpRight size={14} /></Link></header>
    <div className="mt-command"><CatalogSearch key={`${market}:${query}`} id={searchId} market={market} initialQuery={query} onSelect={a => open(workspaceAssetHref(a.beat_id))} marketCoins={!isStock ? { coins, onSelect: id => open(workspaceCoinHref(id)) } : undefined} /><span className="mt-command-hint">One asset. The whole picture.</span></div>
    {unavailable && <p className="mt-notice" role="status">That asset could not be resolved. Search by its name or ticker.</p>}
    <section className="mt-price-ribbon" aria-label={isStock ? "Featured stock prices" : "Featured crypto prices"}>
      {isStock ? featuredStocks.map(stock => {
        const price = stockPriceFor(priceData, stock.beat_id);
        return <Link className="mt-price-card" key={stock.beat_id} href={workspaceAssetHref(stock.beat_id)} scroll={false} data-direction={direction(price?.change_percent ?? null)}>
          <span className="mt-price-card-top"><span className="mt-asset-monogram">{stock.ticker.slice(0, 1)}</span><strong>{stock.ticker}</strong><ArrowUpRight size={14} /></span>
          <span className="mt-price-card-name">{stock.label}</span>
          <b>{price ? money(price.price) : "—"}</b><PriceMove value={price?.change_percent ?? null} />
          <small>{price ? <>{price.kind === "midpoint" ? "Midpoint" : "Last price"} · <PriceTime price={price} /></> : stockPrices.stocks ? "Price unavailable" : "Loading price…"}</small>
        </Link>;
      }) : coins.slice(0, 6).map(coin => <Link className="mt-price-card" key={coin.id} href={workspaceCoinHref(coin.id)} scroll={false} data-direction={direction(coin.change_24h)}>
        <span className="mt-price-card-top"><span className="mt-asset-monogram">{coin.symbol.slice(0, 1).toUpperCase()}</span><strong>{coin.symbol.toUpperCase()}</strong><ArrowUpRight size={14} /></span>
        <span className="mt-price-card-name">{coin.name}</span><b>{coin.price_usd === null ? "—" : money(coin.price_usd)}</b><PriceMove value={coin.change_24h === null ? null : coin.change_24h * 100} /><small>24h change{!cryptoFresh && " · Last snapshot"}</small>
      </Link>)}
    </section>
    {isStock && <p className="mt-price-source">Alpaca · {priceData?.feed.toUpperCase() ?? "IEX / SIP"} · Latest available prices · Change vs prior close{stockPrices.stocks?.failed && " · Refresh unavailable"}</p>}
    <section className="mt-health" aria-label="Market and service status">
      <div><span><CircleDot size={13} /> {isStock ? "Price feed" : "Price source"}</span><strong>{isStock ? priceData ? "Latest prices" : stockPrices.stocks?.failed ? "Refresh unavailable" : "Loading prices" : cryptoStatus}</strong><small>{isStock ? `Alpaca · ${priceData?.feed.toUpperCase() ?? "coverage pending"}` : crypto.snapshot?.source ?? "Checking market provider"}</small></div>
      <div><span><Layers3 size={13} /> {isStock ? "Stock universe" : "Market snapshot"}</span><strong>{isStock ? universe.length : coins.length || "—"}<em>{isStock ? "securities" : "coins"}</em></strong><small>{isStock ? "S&P 500 snapshot · SPY benchmark" : crypto.snapshot?.data.coverage === "market_cap_ranked" ? "Ranked market-cap coverage" : "Tracked basket · ranks unavailable"}</small></div>
      <div><span><ShieldCheck size={13} /> {isStock ? "Screen coverage" : "Market measurement"}</span><strong>{isStock ? counts?.screened ?? "—" : "24h"}<em>{isStock ? "screened" : "price change"}</em></strong><small>{isStock ? counts ? `${counts.warming_up} warming · ${counts.held} held` : "Waiting for current coverage" : "Observed moves, not setup predictions"}</small></div>
      <div><span><Bell size={13} /> {isStock ? "Active setups" : "Forecast coverage"}</span><strong>{isStock ? loading ? "—" : active.length : "BTC / ETH"}<em>{isStock ? "current" : "hourly"}</em></strong><small>{isStock ? "Expiry and data holds applied" : "Experimental · separate forward record"}</small></div>
    </section>
    <div className="mt-workbench">
      <aside className="mt-universe" aria-label={isStock ? "Stock market list" : "Crypto market list"}>
        <div className="mt-panel-heading"><h2>{isStock ? "Stocks" : "Crypto"}<span>{isStock ? universe.length : coins.length}</span></h2><button type="button" className="mt-icon-button" aria-label="Refresh market data" onClick={refreshMarket}><RefreshCw size={14} /></button></div>
        <div className="mt-list-tabs" aria-label="Filter market list">{([['all', 'All'], ...(isStock ? [['setups', 'Setups']] : []), ['saved', 'Saved']] as Array<[typeof filter, string]>).map(([id, name]) => <button key={id} type="button" aria-pressed={filter === id} onClick={() => { setFilter(id); setLimit(60); }}>{name}{id === "setups" && <span>{active.length}</span>}</button>)}</div>
        <label className="mt-list-search"><Search size={13} /><input aria-label="Filter market list" type="search" placeholder="Filter this list…" value={listSearch} onChange={e => { setListSearch(e.target.value); setLimit(60); }} /></label>
        <Link className="mt-overview-link" href={workspaceMarketHref(market)} scroll={false} aria-current={!asset && !coinId ? "page" : undefined}><Layers3 size={14} />Market overview<ArrowRight size={13} /></Link>
        <div className="mt-list-column-label"><span>Asset</span><span>{isStock ? "Price / change" : "Price / 24h"}</span></div>
        <div className="mt-market-list" data-lenis-prevent>
          {isStock ? filteredStocks.slice(0, limit).map(stock => {
            const priceAsset = stockAssets.get(stock.symbol);
            const price = priceAsset ? stockPriceFor(priceData, priceAsset.beat_id) : undefined;
            return <div className="mt-market-row" key={stock.symbol} data-selected={asset?.ticker === stock.symbol}>
              <button className="mt-save" type="button" aria-label={`${saved.includes(stock.symbol) ? "Unsave" : "Save"} ${stock.symbol}`} aria-pressed={saved.includes(stock.symbol)} onClick={() => toggleSaved(stock.symbol)}><Star size={12} /></button>
              <Link href={workspaceStockHref(stock.symbol, stock.beat_id)} scroll={false} aria-current={asset?.ticker === stock.symbol ? "true" : undefined}>
                <span><strong>{stock.symbol}</strong><small>{stock.label}</small></span><span><b>{price ? money(price.price) : "—"}</b><PriceMove value={price?.change_percent ?? null} />{price ? <PriceTime price={price} /> : <small>{stockPrices.stocks ? "No price" : "Loading…"}</small>}</span>
              </Link></div>;
          }) : filteredCoins.slice(0, limit).map(coin => <div className="mt-market-row" key={coin.id} data-selected={selectedCoin?.id === coin.id}>
            <button className="mt-save" type="button" aria-label={`${saved.includes(coin.id) ? "Unsave" : "Save"} ${coin.symbol.toUpperCase()}`} aria-pressed={saved.includes(coin.id)} onClick={() => toggleSaved(coin.id)}><Star size={12} /></button>
            <Link href={workspaceCoinHref(coin.id)} scroll={false} aria-current={selectedCoin?.id === coin.id ? "true" : undefined}><span><strong>{coin.symbol.toUpperCase()}</strong><small>{coin.name}</small></span><span><b>{coin.price_usd === null ? "—" : money(coin.price_usd)}</b><PriceMove value={coin.change_24h === null ? null : coin.change_24h * 100} />{!cryptoFresh && <small>Last snapshot</small>}</span></Link>
          </div>)}
          {!shown && <p className="mt-list-empty" role="status">{filter === "saved" ? "Save assets with the star to build your own list." : filter === "setups" ? "No active setups. Held and expired records stay in the history below." : !isStock && !crypto.snapshot ? crypto.loading ? "Checking market prices…" : "Market prices unavailable. Use refresh to try again." : "No matching assets."}</p>}
          {shown > limit && <button className="mt-load-more" type="button" onClick={() => setLimit(n => n + 60)}>Show more · {Math.min(limit, shown)} of {shown}<ChevronDown size={13} /></button>}
        </div>
        <p className="mt-list-foot">{saveError ? "Saved list unavailable in this browser." : "Saved assets stay in this browser."}</p>
      </aside>
      <section className="mt-investigation" aria-label="Market investigation" aria-live="polite">
        <div className="mt-panel-heading"><span className="mt-pane-label"><CircleDot size={13} />{selectionName ?? "Market overview"}</span><span className="mt-note">Price · news · evidence</span></div>
        <div className="mt-investigation-content">
          {selectedRecord ? <StockSetupRecord key={selectedRecord.id} alert={selectedRecord} revision={feed?.generated_at ?? ""} onClose={() => setRecordId(null)} />
            : asset ? <AssetWorkspace key={asset.beat_id} asset={asset} coin={selectedCoin} crypto={crypto} />
            : coinId ? <CoinWorkspace key={coinId} id={coinId} crypto={crypto} />
            : <>
              <div className="mt-overview-heading"><span className="mt-kicker">{isStock ? "THE STOCK PULSE" : "THE CRYPTO PULSE"}</span><h2>The numbers move.<br /><span>Get the story.</span></h2><p>Choose an asset to bring its price, original reporting and research into focus.</p></div>
              {isStock && <details className="mt-coverage-details"><summary>Screening coverage<ChevronDown size={14} /></summary><section className="mt-coverage-field" aria-label="Screen coverage map"><div><strong>Across the universe</strong><span>{counts ? `${counts.screened} screened / ${universe.length} stocks` : status}</span></div><div className="mt-field" aria-hidden="true" data-monitoring={status === "Monitoring"}>{universe.map(s => <i key={s.symbol} data-state={!readHold ? rows.get(s.symbol)?.state : undefined} />)}</div><p>Each square is one stock. <span className="mt-field-key" /> Screened <span className="mt-field-key is-setup" /> Setup <span className="mt-field-key is-held" /> Held or awaiting data</p></section></details>}
              {isStock && <section className="mt-current-setups"><div className="mt-section-heading"><h3>Current setups</h3><span>{active.length} active</span></div>{active.length ? active.slice(0, 4).map(a => <SetupPreview key={a.id} alert={a} onInspect={setRecordId} />) : <div className="mt-no-setup"><ShieldCheck size={20} /><div><strong>{loading ? "Checking the latest scan" : "No active setups to review"}</strong><p>{error ? "The last scan could not be read. Browse prices and reporting while it refreshes." : feed?.status === "market_closed" ? "Explore the latest prices and company reporting. New setups appear when fresh measurements meet the screening checks." : stale ? "Waiting for a current scan before showing actionable setups." : feed?.message ?? "A price move alone is not a qualifying setup."}</p></div></div>}</section>}
              <MarketDiscovery key={market} market={market} id="news" />
            </>}
        </div>
      </section>
      <aside className="mt-agent-pane" aria-label="Agent evidence and delivery">
        <div className="mt-panel-heading"><h2><Code2 size={14} /> Agent view</h2><span className="mt-preview-badge">Actual state</span></div>
        <div className="mt-agent-content">
          <div className="mt-agent-title"><span className="mt-kicker">{selectionName ?? (isStock ? "STOCK WORKSPACE" : "CRYPTO WORKSPACE")}</span><h3>{selectedAlert ? "Follow the setup." : "Evidence before an alert."}</h3><p>{selectedAlert ? selectedAlert.reason : isStock ? (feed?.status === "market_closed" ? undefined : selectedRow?.reason) ?? "Select a stock to see its screening state alongside the original reporting." : "Crypto prices and news are available. The S&P 500 setup detector does not run on coins."}</p></div>
          {selectedAlert && <><div className="mt-record-state"><span>Setup state</span><strong>{selectedAlert.state.replaceAll("_", " ")}</strong></div><dl className="mt-agent-facts"><div><dt>Measurement valid until</dt><dd>{stamp(selectedAlert.valid_until)}</dd></div><div><dt>Lifetime ends</dt><dd>{stamp(selectedAlert.expires_at)}</dd></div><div><dt>Version</dt><dd>{selectedAlert.version}</dd></div></dl><button className="mt-button mt-button-primary" type="button" onClick={() => setRecordId(selectedAlert.id)}>Open lifecycle record<ArrowRight size={14} /></button></>}
          {isStock && <><section className="mt-agent-section"><h4><ShieldCheck size={14} /> Screening checks</h4><dl className="mt-agent-facts"><div><dt>Relative move</dt><dd>{selectedRow?.metrics ? percent(selectedRow.metrics.relative_return_bps) : "Not measured"}</dd></div><div><dt>Relative volume</dt><dd>{selectedRow?.metrics ? `${selectedRow.metrics.relative_volume.toFixed(1)}×` : "Not measured"}</dd></div><div><dt>Observed spread</dt><dd>{selectedRow?.metrics ? `${selectedRow.metrics.spread_bps.toFixed(1)} bp` : "Not measured"}</dd></div><div><dt>Baseline</dt><dd>{selectedRow?.baseline ? `${selectedRow.baseline.contiguous_minutes} / ${selectedRow.baseline.required_minutes} min` : "Not available"}</dd></div></dl>{selectedRow?.metrics && <p className="mt-note">Measured {stamp(selectedRow.metrics.measured_at)}. A measured hold is not an active setup.</p>}</section>
          <section className="mt-agent-section"><h4><Network size={14} /> Kumo prediction</h4><strong className="mt-model-state">{prediction ? `${(prediction.probability * 100).toFixed(1)}%` : readHold ? "Status unavailable" : terminalWorker(feed, now)}</strong><p>{prediction ? "Recorded probability of a positive 15-minute relative move after the cost scenario." : "No current prediction for this selection. Detection works independently of Kumo."}</p>{prediction && <p className="mt-note">Issued {stamp(prediction.issued_at)} · Valid until {stamp(prediction.valid_until)}</p>}<p className="mt-note">{feed?.model?.training?.observed ?? 0} / 120 observations · {feed?.model?.training?.trading_dates ?? 0} / 6 trading dates</p></section>
          <section className="mt-agent-section"><h4><Bell size={14} /> Notification delivery</h4><strong>{error || !feed ? "Checking delivery" : feed.delivery.configured ? "Webhook configured" : "Webhook not configured"}</strong><p>{feed?.delivery.configured ? `${feed.delivery.delivered} acknowledged · ${feed.delivery.pending} pending · ${feed.delivery.failed} failed` : "MCP reads are available. Automatic notifications need a configured signed webhook."}</p></section></>}
          {!isStock && <section className="mt-agent-section"><h4><Network size={14} /> Forecast coverage</h4><p>BTC and ETH have experimental hourly forecasts and a separate measured record. Other coins do not have a published prediction.</p><Link className="mt-text-link" href="#market-record">See forecast record<ArrowDownRight size={14} /></Link></section>}
          <details className="mt-payload"><summary><Code2 size={14} /> Inspect current payload <ChevronDown size={13} /></summary><pre>{JSON.stringify(payload, null, 2)}</pre><p className="mt-note">Selected public fields from this view. Full responses, events and cursors are available through the API.</p><CopyControl text={JSON.stringify(payload, null, 2)} label="Copy JSON" /></details>
          <section className="mt-agent-connect"><h4>Give your agent the same view.</h4><code>{RAREBIRD_MCP_URL}</code><CopyControl text={RAREBIRD_MCP_URL} label="Copy MCP URL" /><Link className="mt-text-link" href="/docs/quickstart">Connection guide<ArrowUpRight size={13} /></Link></section>
        </div>
      </aside>
    </div>
    <div className="mt-workbench-foot"><span>{isStock ? `Last scan · ${stamp(feed?.source.last_scan_at)}` : `Snapshot · ${stamp(crypto.snapshot?.fetched_at)}`}</span><span>Original sources. Explicit expiry. Measured outcomes.</span></div>
    <details className="mt-record-drawer" id="market-record" onToggle={event => setRecordOpen(event.currentTarget.open)}><summary><span><ShieldCheck size={16} /><span>{isStock ? "Setup history & performance" : "Hourly forecast record"}<small>{isStock ? "Every retained setup, including expired and invalidated records" : "BTC and ETH only · recorded predictions and outcomes"}</small></span></span><ChevronDown size={17} /></summary><div>{recordOpen && (isStock ? <StockScreener snapshot={screen} embedded /> : <ForecastWorkspace />)}</div></details>
  </div>;
}
