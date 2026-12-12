export type ResearchStockQuote = { symbol: string; bid: number; ask: number; midpoint: number; observed_at: string };
export type ResearchStockPrice = {
  symbol: string; price: number; observed_at: string;
  kind: "trade" | "minute_close" | "daily_close" | "midpoint";
  change_percent: number | null;
};
export type ResearchStockQuotes = { source: "alpaca"; feed: "iex" | "sip"; coverage: string; fetched_at: string; quotes: Record<string, ResearchStockQuote>; prices?: Record<string, ResearchStockPrice> };
