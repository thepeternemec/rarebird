import { createHash } from "node:crypto";
import { SEED_BEATS, CRYPTO_CATALOG_PRICES } from "@rarebird/contracts";
import { searchGoogleNews } from "./providers/googlenews.js";
import { CRYPTO_FEEDS, assertFeedXml, buildNameIndex, matchAssets, parseFeed } from "./providers/cryptofeeds.js";
import { RETENTION_MS, REFRESH_MS, iso, type Memory, type Quote, type Report } from "./memory.js";

const stocks = SEED_BEATS.filter(b => !b.asset || b.asset === "equity" || b.asset === "etf");
const tracked = SEED_BEATS.filter(b => !b.asset || b.asset === "equity" || b.asset === "crypto");
const equities = tracked.filter(b => b.asset !== "crypto");
const coins = tracked.filter(b => b.asset === "crypto");
const index = buildNameIndex(tracked);
const byId = new Map(SEED_BEATS.map(b => [b.beat_id, b]));
const MARKET_FEEDS = [
  { id: "cnbc-markets", publisher: "CNBC Markets", url: "https://www.cnbc.com/id/10000664/device/rss/rss.html" },
  { id: "marketwatch", publisher: "MarketWatch", url: "https://feeds.content.dowjones.io/public/rss/mw_topstories" },
];
const hash = (value: string) => createHash("sha256").update(value).digest("hex").slice(0, 24);
const finite = (value: unknown): value is number => typeof value === "number" && Number.isFinite(value);
const nullable = (value: unknown) => finite(value) ? value : null;
const object = (value: unknown): Record<string, any> => value && typeof value === "object" && !Array.isArray(value) ? value as Record<string, any> : {};
const validTime = (value: unknown, now: number): value is string => typeof value === "string" && Number.isFinite(Date.parse(value)) && Date.parse(value) <= now;

/** Fixed provider URLs, no retries, bounded response bodies and one deadline for the entire batch. */
export function boundedFetch(fetcher: typeof fetch, deadline: AbortSignal): typeof fetch {
  return async (url, init) => {
    const response = await fetcher(url, { ...init, redirect: "error", signal: AbortSignal.any([deadline, init?.signal ?? AbortSignal.timeout(8000)]) });
    if (!response.ok || !response.body) return response;
    const length = Number(response.headers.get("content-length"));
    if (length > 2_000_000) { await response.body.cancel(); throw new Error("provider_response_too_large"); }
    const chunks: Uint8Array[] = [], reader = response.body.getReader(); let bytes = 0;
    try { while (true) { const result = await reader.read(); if (result.done) break; bytes += result.value.byteLength;
      if (bytes > 2_000_000) throw new Error("provider_response_too_large"); chunks.push(result.value); } }
    catch (error) { await reader.cancel().catch(() => {}); throw error; }
    return new Response(Buffer.concat(chunks), { status: response.status, headers: response.headers });
  };
}
async function limited<T>(tasks: Array<() => Promise<T>>, concurrency = 4) {
  const results: PromiseSettledResult<T>[] = new Array(tasks.length); let cursor = 0;
  await Promise.all(Array.from({ length: Math.min(concurrency, tasks.length) }, async () => {
    while (cursor < tasks.length) { const i = cursor++; try { results[i] = { status: "fulfilled", value: await tasks[i]!() }; }
      catch (reason) { results[i] = { status: "rejected", reason }; } }
  }));
  return results;
}
export type CollectionStats = { duration_ms: number; news_requests: number; news_succeeded: number; google_requests: number; feed_requests: number };
export type Collection = { reports: Report[]; quotes: Quote[]; news_sources: number; notes: string[]; stats?: CollectionStats };
export function makeReport(title: string, url: string, source: string, published: string | null, now: number, candidates?: string[]): Report | null {
  if (!published || !validTime(published, now) || Date.parse(published) <= now - RETENTION_MS || !title.trim() || title.length > 500 || !source || source.length > 120 || url.length > 1000) return null;
  try { const u = new URL(url); if (!["http:", "https:"].includes(u.protocol) || u.username || u.password) return null; } catch { return null; }
  const ids = [...new Set([...(candidates ?? []), ...matchAssets(title, index, 4).map(row => row.beat_id)])].filter(id => byId.has(id)).slice(0, 4);
  if (!ids.length) return null;
  return { id: `r_${hash(JSON.stringify([title.trim(), url, source]))}`, title: title.trim(), url, source, published_at: iso(Date.parse(published)), first_seen_at: iso(now), candidates: ids, scores: {} };
}

// Bare symbols are candidates only in crypto feeds and crypto-specific searches.
// Ignore pair denominators and ambiguous words (HYPE still needs $HYPE or Hyperliquid).
function cryptoMentions(title: string): string[] {
  if (title.length > 500) return [];
  const candidates: string[] = [];
  for (const match of title.matchAll(/\b(?:BTC|ETH|SOL|AVAX|USDT|ZEC)\b/g)) {
    if (/[/-]\s*$/.test(title.slice(0, match.index))) continue;
    const id = index.tickers.get(match[0]);
    if (id && byId.get(id)?.asset === "crypto") candidates.push(id);
  }
  return candidates;
}

export async function collectProviders(_previous: Memory, now: number, fetcher: typeof fetch = fetch): Promise<Collection> {
  const request = boundedFetch(fetcher, AbortSignal.timeout(100_000)), notes: string[] = [];
  const slot = Math.floor(now / REFRESH_MS);
  // The catalog groups stocks before coins. Rotate each independently to
  // cover both on every pass and sweep both within the 12-hour window.
  const rotate = (catalog: typeof tracked, count: number) =>
    Array.from({ length: count }, (_, i) => catalog[(slot * count + i) % catalog.length]!.label);
  const stockNames = rotate(equities, 24);
  const queries = [
    { id: "google-stocks", crypto: false, when: "1d", keywords: ["stock earnings", "stock buyback", "merger agreement", "FDA approval", "earnings guidance", "dividend increase", "analyst upgrade", "investor lawsuit"] },
    { id: "google-crypto", crypto: true, when: "2h", keywords: ["Bitcoin", "Ethereum", "Solana", "Hyperliquid", "crypto hack", "token unlock", "crypto ETF", "crypto regulation", "stablecoin", "exchange listing", "protocol upgrade", "token burn"] },
    ...[0, 1, 2].map(i => ({ id: `google-stocks-${i + 1}`, crypto: false, when: "1d", keywords: stockNames.slice(i * 8, i * 8 + 8) })),
    { id: "google-coins", crypto: true, when: "1d", keywords: rotate(coins, 8) },
  ];
  const googleTasks = queries.map(q => async () => (await searchGoogleNews(q.keywords, { when: q.when, maxAttempts: 1, requestTimeoutMs: 8000 }, request)).flatMap(a => {
      const row = makeReport(a.title, a.url, a.source.title, a.dateTime, now, q.crypto ? cryptoMentions(a.title) : undefined); return row ? [row] : [];
    }));
  const feeds = [...CRYPTO_FEEDS, ...MARKET_FEEDS];
  const feedTasks = feeds.map(feed => async () => {
      const response = await request(feed.url, { headers: { Accept: "application/rss+xml, application/xml", "User-Agent": "Rarebird/1.0 (+https://www.rarebird.network)" } });
      if (!response.ok) throw new Error("source_unavailable");
      const xml = await response.text();
      assertFeedXml(xml);
      const crypto = CRYPTO_FEEDS.includes(feed);
      return parseFeed(xml, feed.publisher).flatMap(a => {
        const row = makeReport(a.title, a.url, a.publisher, a.published_at, now, crypto ? cryptoMentions(a.title) : undefined);
        return row ? [row] : [];
      });
    });
  const marketTasks: Array<() => Promise<Quote[]>> = [];
  const key = process.env.ALPACA_API_KEY ?? process.env.APCA_API_KEY_ID, secret = process.env.ALPACA_SECRET_KEY ?? process.env.APCA_API_SECRET_KEY;
  const feed = process.env.RAREBIRD_STOCK_FEED === "sip" ? "sip" : "iex";
  if (key && secret) {
    for (let offset = 0; offset < stocks.length; offset += 300) {
      const batch = stocks.slice(offset, offset + 300);
      marketTasks.push(async () => {
        const response = await request("https://data.alpaca.markets/v2/stocks/snapshots?" + new URLSearchParams({ symbols: batch.map(b => b.ticker).join(","), feed }), {
          headers: { "APCA-API-KEY-ID": key, "APCA-API-SECRET-KEY": secret, Accept: "application/json" }, signal: AbortSignal.timeout(8000) });
        if (!response.ok) throw new Error("stock_provider_unavailable");
        const data = object(await response.json());
        return batch.flatMap(b => {
          const row = object(data[b.ticker]);
          const prices = ([ ["latestTrade", "p", "trade"], ["minuteBar", "c", "minute_close"], ["dailyBar", "c", "daily_close"] ] as const)
            .flatMap(([field, price, kind]) => { const part = object(row[field]); return finite(part[price]) && part[price] > 0 && validTime(part.t, now) ? [{ price: part[price] as number, observed_at: part.t as string, kind }] : []; })
            .sort((a, b) => Date.parse(b.observed_at) - Date.parse(a.observed_at));
          const chosen = prices[0]; if (!chosen) return [];
          const prior = object(row.prevDailyBar), q = object(row.latestQuote);
          const quoted = validTime(q.t, now) && now - Date.parse(q.t) <= REFRESH_MS && finite(q.bp) && q.bp > 0 && finite(q.ap) && q.ap >= q.bp;
          return [{ beat_id: b.beat_id, symbol: b.ticker, ...chosen, collected_at: iso(now), provider: "alpaca" as const,
            source_url: "https://alpaca.markets/data", feed, change_percent: finite(prior.c) && prior.c > 0 && validTime(prior.t, now) && Date.parse(prior.t) < Date.parse(chosen.observed_at) ? (chosen.price / prior.c - 1) * 100 : null,
            change_horizon: "prior_close" as const, bid: quoted ? q.bp : null, ask: quoted ? q.ap : null, change_1h_percent: null, market_cap: null, volume_24h: null, provider_id: null }];
        });
      });
    }
  } else notes.push("Stock provider credentials are absent; reporting remains independent of price coverage.");
  const mapping = CRYPTO_CATALOG_PRICES.filter(b => b.coingecko_id), counts = new Map<string, number>();
  mapping.forEach(b => counts.set(b.coingecko_id!, (counts.get(b.coingecko_id!) ?? 0) + 1));
  const pinned = mapping.filter(b => counts.get(b.coingecko_id!) === 1);
  for (let offset = 0; offset < pinned.length; offset += 200) {
    const batch = pinned.slice(offset, offset + 200), byProvider = new Map(batch.map(b => [b.coingecko_id, b]));
    marketTasks.push(async () => {
      const response = await request("https://api.coingecko.com/api/v3/coins/markets?" + new URLSearchParams({ vs_currency: "usd", ids: batch.map(b => b.coingecko_id).join(","), per_page: "250", page: "1", sparkline: "false", price_change_percentage: "1h,24h" }), { signal: AbortSignal.timeout(8000) });
      if (!response.ok) throw new Error("crypto_provider_unavailable");
      const raw: unknown = await response.json(); if (!Array.isArray(raw)) throw new Error("crypto_provider_invalid");
      return raw.flatMap(value => {
        const q = object(value), b = byProvider.get(q.id);
        if (!b || !finite(q.current_price) || q.current_price <= 0 || !validTime(q.last_updated, now)) return [];
        return [{ beat_id: b.beat_id, symbol: b.ticker, price: q.current_price, observed_at: q.last_updated, collected_at: iso(now), provider: "coingecko" as const,
          source_url: `https://www.coingecko.com/en/coins/${b.coingecko_id}`, kind: "reference_price" as const, feed: "reference",
          change_percent: nullable(q.price_change_percentage_24h), change_horizon: "24h" as const, change_1h_percent: nullable(q.price_change_percentage_1h_in_currency),
          bid: null, ask: null, market_cap: nullable(q.market_cap), volume_24h: nullable(q.total_volume), provider_id: b.coingecko_id }];
      });
    });
  }
  const started = performance.now();
  const [google, feedResults, market] = await Promise.all([limited(googleTasks, 4), limited(feedTasks, 8), limited(marketTasks, 2)]);
  const news = [...google, ...feedResults];
  const sources = news.filter(r => r.status === "fulfilled");
  const failedMarkets = market.filter(r => r.status === "rejected").length;
  if (sources.length !== news.length) {
    // Publish only our fixed source identifiers. Responses and exception
    // messages can contain arbitrary third-party text or request URLs.
    const failed = [...queries, ...feeds].filter((_, i) => news[i]?.status === "rejected").map(source => source.id);
    notes.push(`${failed.length} of ${news.length} news requests were unavailable (${failed.join(", ")}). No immediate retries.`);
  }
  if (failedMarkets) notes.push(`${failedMarkets} market batches were unavailable; original saved observation times are preserved.`);
  return { reports: sources.flatMap(r => r.status === "fulfilled" ? r.value : []), quotes: market.flatMap(r => r.status === "fulfilled" ? r.value : []), news_sources: sources.length, notes,
    stats: { duration_ms: Math.max(0, Math.round(performance.now() - started)), news_requests: news.length, news_succeeded: sources.length,
      google_requests: googleTasks.length, feed_requests: feedTasks.length } };
}
