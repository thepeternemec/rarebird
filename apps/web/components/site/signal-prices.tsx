"use client";

import { useCallback, useEffect, useState } from "react";
import { ArrowUpRight } from "lucide-react";
import type { CryptoMarketRow, CryptoMarketsPayload, Sourced } from "@rarebird/contracts";
import type { ResearchStockQuotes, ResearchStockPrice } from "@rarebird/api";
import type { LookupAsset } from "./landing-lookup-data";
import { API_BASE } from "./content";
import "./market-discovery.css";

const money = new Intl.NumberFormat("en-US", { style: "currency", currency: "USD", maximumSignificantDigits: 7 });
const percent = new Intl.NumberFormat("en-US", { style: "percent", signDisplay: "exceptZero", maximumFractionDigits: 2 });
const time = new Intl.DateTimeFormat(undefined, { month: "short", day: "numeric", hour: "numeric", minute: "2-digit" });
const normalize = (value: string) => value.toLowerCase().replace(/[^a-z0-9]/g, "");

export function useSignalPrices(assets: LookupAsset[]) {
  const ids = [...new Set(assets.filter(asset => asset.asset === "equity").map(asset => asset.beat_id))].sort().join(",");
  const needsCrypto = assets.some(asset => asset.asset === "crypto");
  const [stocks, setStocks] = useState<{ ids: string; data: ResearchStockQuotes | null; failed: boolean }>();
  const [crypto, setCrypto] = useState<Sourced<CryptoMarketsPayload> | null>();
  const [now, setNow] = useState(0);
  const [revision, setRevision] = useState(0);
  const refresh = useCallback(() => setRevision(value => value + 1), []);

  useEffect(() => {
    if (!ids) return;
    let current: AbortController | undefined;
    let stopped = false;
    async function refresh() {
      if (document.hidden || current) return;
      const request = new AbortController();
      current = request;
      try {
        const selected = ids.split(",");
        const signal = AbortSignal.any([request.signal, AbortSignal.timeout(12_000)]);
        const batches = await Promise.all(Array.from({ length: Math.ceil(selected.length / 100) }, async (_, index) => {
          const response = await fetch(API_BASE + "/v2/stock-quotes?beats=" + encodeURIComponent(selected.slice(index * 100, (index + 1) * 100).join(",")), { signal });
          if (!response.ok) throw new Error("Stock quotes unavailable");
          return await response.json() as ResearchStockQuotes;
        }));
        const data: ResearchStockQuotes = { ...batches[0]!, quotes: Object.assign({}, ...batches.map(batch => batch.quotes)), prices: Object.assign({}, ...batches.map(batch => batch.prices)) };
        if (!stopped) setStocks(previous => ({ ids, data: previous?.ids === ids && previous.data
          ? { ...data, quotes: { ...previous.data.quotes, ...data.quotes }, prices: { ...previous.data.prices, ...data.prices } }
          : data, failed: false }));
      } catch {
        if (!stopped) setStocks(previous => ({ ids, data: previous?.ids === ids ? previous.data : null, failed: true }));
      } finally { current = undefined; }
    }
    void refresh();
    const timer = window.setInterval(refresh, 15_000);
    document.addEventListener("visibilitychange", refresh);
    return () => { stopped = true; current?.abort(); window.clearInterval(timer); document.removeEventListener("visibilitychange", refresh); };
  }, [ids, revision]);

  useEffect(() => {
    if (!needsCrypto) return;
    let current: AbortController | undefined;
    async function refresh() {
      if (document.hidden || current) return;
      const request = new AbortController();
      current = request;
      try {
        const signal = AbortSignal.any([request.signal, AbortSignal.timeout(10_000)]);
        const response = await fetch(API_BASE + "/v2/markets", { signal });
        if (!response.ok) throw new Error("Crypto prices unavailable");
        const result = await response.json() as Sourced<CryptoMarketsPayload>;
        if (!request.signal.aborted) setCrypto(result);
      } catch {
        if (!request.signal.aborted) setCrypto(previous => previous ?? null);
      } finally {
        if (!request.signal.aborted) setNow(Date.now());
        current = undefined;
      }
    }
    void refresh();
    const timer = window.setInterval(refresh, 60_000);
    document.addEventListener("visibilitychange", refresh);
    return () => {
      current?.abort();
      window.clearInterval(timer);
      document.removeEventListener("visibilitychange", refresh);
    };
  }, [needsCrypto]);

  useEffect(() => {
    setNow(Date.now());
    const timer = window.setInterval(() => setNow(Date.now()), 5000);
    return () => window.clearInterval(timer);
  }, []);
  return { stocks: stocks?.ids === ids ? stocks : undefined, crypto, now, refresh };
}

export function stockPriceFor(data: ResearchStockQuotes | null | undefined, id: string): ResearchStockPrice | undefined {
  const price = data?.prices?.[id];
  if (price) return price;
  const quote = data?.quotes[id];
  return quote ? { symbol: quote.symbol, price: quote.midpoint, kind: "midpoint", observed_at: quote.observed_at, change_percent: null } : undefined;
}

function StockQuote({ price, data, failed }: { price: ResearchStockPrice; data: ResearchStockQuotes; failed: boolean }) {
  const label = { trade: "Last trade", minute_close: "Last minute close", daily_close: "Session close", midpoint: "Bid–ask midpoint" }[price.kind];
  const quote = Object.values(data.quotes).find(quote => quote.symbol === price.symbol);
  return <div className="rb-signal-quote rb-signal-crypto rb-signal-stock">
    <div><strong>{money.format(price.price)}</strong>{price.change_percent !== null && <span data-direction={price.change_percent > 0 ? "up" : price.change_percent < 0 ? "down" : "flat"}>{percent.format(price.change_percent / 100)} <small>vs prior close</small></span>}</div>
    <p>{label} · <time dateTime={price.observed_at}>{new Date(price.observed_at).toLocaleString(undefined, price.kind === "daily_close" ? { month: "short", day: "numeric", year: "numeric" } : { month: "short", day: "numeric", hour: "numeric", minute: "2-digit", timeZoneName: "short" })}</time>{failed && " · Refresh unavailable"}</p>
    {quote && <p>Bid {money.format(quote.bid)} · Ask {money.format(quote.ask)} · <time dateTime={quote.observed_at}>{time.format(new Date(quote.observed_at))}</time></p>}
    <p>Alpaca · {data.feed.toUpperCase()}</p>
    <p>{data.coverage}</p>
  </div>;
}

function findCryptoQuote(asset: LookupAsset, rows: CryptoMarketRow[]) {
  const name = normalize(asset.label);
  return rows.find(row => row.symbol.toUpperCase() === asset.ticker.toUpperCase()
    && (normalize(row.name) === name || normalize(row.id) === name));
}

export function SignalPrice({ asset, prices }: { asset: LookupAsset; prices: ReturnType<typeof useSignalPrices> }) {
  if (asset.asset === "equity") {
    if (!prices.stocks) return <p className="rb-signal-price-note">Checking Alpaca stock quote…</p>;
    const data = prices.stocks.data;
    const price = stockPriceFor(data, asset.beat_id);
    if (data && price) return <StockQuote price={price} data={data} failed={prices.stocks.failed} />;
    return <p className="rb-signal-price-note">Alpaca quote unavailable for {asset.ticker}. No substitute price is shown.</p>;
  }
  if (!prices.crypto) return <p className="rb-signal-price-note">{prices.crypto === null ? "Crypto price unavailable" : "Checking crypto price…"}</p>;
  const quote = findCryptoQuote(asset, prices.crypto.data.assets);
  const observedAt = quote?.observed_at;
  if (!quote || !observedAt || !Number.isFinite(Date.parse(observedAt)) || quote.price_usd === null || !Number.isFinite(quote.price_usd)) {
    return <p className="rb-signal-price-note">Crypto price unavailable for {asset.ticker}</p>;
  }
  const age = prices.now - Date.parse(observedAt);
  if (age < -60_000) return <p className="rb-signal-price-note">Crypto price unavailable for {asset.ticker}</p>;
  const stale = prices.crypto.freshness.status !== "fresh" || age > 10 * 60_000;
  const move = quote.change_24h;
  return <div className="rb-signal-quote rb-signal-crypto">
    <div><strong>{money.format(quote.price_usd)}</strong>
      {move !== null && Number.isFinite(move) && <span data-direction={move > 0 ? "up" : move < 0 ? "down" : "flat"}>{percent.format(move)} <small>24h</small></span>}
    </div>
    <a href={"https://www.coingecko.com/en/coins/" + encodeURIComponent(quote.id)} target="_blank" rel="noreferrer">CoinGecko · {stale ? "Last available · " : ""}<time dateTime={observedAt}>{time.format(new Date(observedAt))}</time> <ArrowUpRight size={12} aria-hidden="true" /></a>
  </div>;
}

export function AssetSignalPrice({ asset }: { asset: LookupAsset }) {
  const prices = useSignalPrices([asset]);
  return <div className="rb-signal-selected" aria-label={asset.label + " price"}>
    <SignalPrice asset={asset} prices={prices} />
  </div>;
}
