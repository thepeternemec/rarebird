import type { Asset, ReferenceQuote } from "@rarebird/contracts";
import { getJson } from "./market-source.js";

/**
 * Indicative reference quotes for indices, commodities, bonds/rates and ETFs.
 *
 * The source is Yahoo Finance's public chart endpoint, which is keyless but
 * unofficial: it can rate-limit and it may be delayed or fail independently per
 * symbol. Quotes are labelled `indicative: true` and every figure carries its
 * own source timestamp. They are reference readings, not executable prices.
 */

const SOURCE = "Yahoo Finance";

interface SymbolEntry {
  /** Catalog ticker used in the /v2/topics catalog. */
  ticker: string;
  asset: Asset;
  name: string;
  /** Yahoo Finance symbol. */
  yahoo: string;
}

/** The priceable symbols among the added index/commodity/bond/ETF topics. */
export const REFERENCE_SYMBOLS: readonly SymbolEntry[] = [
  // Indices
  { ticker: "SP500", asset: "index", name: "S&P 500", yahoo: "^GSPC" },
  { ticker: "IXIC", asset: "index", name: "Nasdaq Composite", yahoo: "^IXIC" },
  { ticker: "NDX", asset: "index", name: "Nasdaq 100", yahoo: "^NDX" },
  { ticker: "DJI", asset: "index", name: "Dow Jones Industrial Average", yahoo: "^DJI" },
  { ticker: "RUT", asset: "index", name: "Russell 2000", yahoo: "^RUT" },
  { ticker: "VIX", asset: "index", name: "Cboe Volatility Index", yahoo: "^VIX" },
  // Commodities
  { ticker: "XAU", asset: "commodity", name: "Gold", yahoo: "GC=F" },
  { ticker: "XAG", asset: "commodity", name: "Silver", yahoo: "SI=F" },
  { ticker: "WTI", asset: "commodity", name: "WTI Crude Oil", yahoo: "CL=F" },
  { ticker: "BRENT", asset: "commodity", name: "Brent Crude Oil", yahoo: "BZ=F" },
  { ticker: "HG", asset: "commodity", name: "Copper", yahoo: "HG=F" },
  { ticker: "NG", asset: "commodity", name: "Natural Gas", yahoo: "NG=F" },
  // Bonds and rates
  { ticker: "TNX", asset: "bond", name: "10-Year Treasury Yield", yahoo: "^TNX" },
  { ticker: "TYX", asset: "bond", name: "30-Year Treasury Yield", yahoo: "^TYX" },
  { ticker: "IRX", asset: "bond", name: "13-Week Treasury Bill", yahoo: "^IRX" },
  // ETFs
  { ticker: "SPY", asset: "etf", name: "SPDR S&P 500 ETF", yahoo: "SPY" },
  { ticker: "QQQ", asset: "etf", name: "Invesco QQQ Trust", yahoo: "QQQ" },
  { ticker: "IWM", asset: "etf", name: "iShares Russell 2000 ETF", yahoo: "IWM" },
  { ticker: "DIA", asset: "etf", name: "SPDR Dow Jones ETF", yahoo: "DIA" },
  { ticker: "GLD", asset: "etf", name: "SPDR Gold Shares", yahoo: "GLD" },
  { ticker: "SLV", asset: "etf", name: "iShares Silver Trust", yahoo: "SLV" },
  { ticker: "USO", asset: "etf", name: "United States Oil Fund", yahoo: "USO" },
  { ticker: "TLT", asset: "etf", name: "iShares 20+ Year Treasury Bond ETF", yahoo: "TLT" },
];

interface YahooChart {
  chart: { result?: Array<{ meta?: {
    regularMarketPrice?: number;
    regularMarketChangePercent?: number;
    regularMarketTime?: number;
    currency?: string;
    longName?: string;
    shortName?: string;
  } }>; error: null | { code: string; description: string } };
}

export function referenceQuoteFromYahoo(entry: SymbolEntry, data: YahooChart): ReferenceQuote {
  const meta = data.chart.result?.[0]?.meta;
  if (!meta || typeof meta.regularMarketPrice !== "number" || !Number.isFinite(meta.regularMarketPrice)) {
    throw new Error("no quote returned");
  }
  const change = typeof meta.regularMarketChangePercent === "number" ? meta.regularMarketChangePercent : null;
  const marketTime = meta.regularMarketTime
    ? new Date(meta.regularMarketTime * 1000).toISOString()
    : "";
  return {
    ticker: entry.ticker,
    asset: entry.asset,
    name: meta.longName || meta.shortName || entry.name,
    price: meta.regularMarketPrice,
    change_percent: change,
    currency: meta.currency || "USD",
    market_time: marketTime,
    indicative: true,
  };
}

export async function fetchReferenceQuote(
  entry: SymbolEntry,
  fetchImpl: typeof fetch = fetch,
): Promise<ReferenceQuote> {
  const url = `https://query1.finance.yahoo.com/v8/finance/chart/${encodeURIComponent(entry.yahoo)}?interval=1d&range=1d`;
  const data = await getJson<YahooChart>(url, fetchImpl);
  if (data.chart.error) throw new Error(data.chart.error.description || data.chart.error.code || "provider error");
  return referenceQuoteFromYahoo(entry, data);
}

export async function referenceQuotes(symbols: readonly string[], fetchImpl: typeof fetch = fetch) {
  const selected = symbols.length
    ? REFERENCE_SYMBOLS.filter((entry) => symbols.includes(entry.ticker))
    : [...REFERENCE_SYMBOLS];
  const quotes: ReferenceQuote[] = [];
  const failed: Array<{ ticker: string; error: string }> = [];
  await Promise.all(selected.map(async (entry) => {
    try {
      quotes.push(await fetchReferenceQuote(entry, fetchImpl));
    } catch (error) {
      failed.push({ ticker: entry.ticker, error: (error as Error).message });
    }
  }));
  return {
    source: SOURCE,
    fetched_at: new Date().toISOString(),
    ttl_seconds: 300,
    quotes,
    failed,
  };
}
