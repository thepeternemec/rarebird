import { boundedFetch } from "./bounded-fetch.js";
export { boundedFetch } from "./bounded-fetch.js";
import { createHash } from "node:crypto";
import { SEED_BEATS, CRYPTO_CATALOG_PRICES, discoveryHeadline } from "@rarebird/contracts";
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

// Require the action to belong to the symbol. A financial term elsewhere in
// the headline is insufficient. Shared tickers have no owner in index.tickers.
const ordinary = /\b(?:ALL|APP|ARE|CAN|CAR|CAT|COIN|COST|DATA|DOG|GAS|HAS|HOT|KEY|LINK|MAN|MEME|NEAR|NET|NFT|NOW|ONE|OUT|RED|RUN|SUN|TEAM|TECH|UNIT|WAY|WELL|WIN)\b/;
const companyActions = [
  /^\s+(?:raises|cuts|lifts|revises|withdraws)\s+(?:(?:full[- ]year|annual|quarterly|earnings|revenue|profit|FY\d*)\s+){0,2}guidance\b/i,
  /^\s+(?:announces|approves|declares)\s+(?:an?\s+)?(?:new\s+)?(?:\$[\d,.]+(?:\s*(?:[bm]|billion|million))?\s+)?(?:buyback|dividend|share repurchase|merger)\b/i,
  /^\s+(?:(?:to recall|recalls)\s+\d[\d,]*|agrees to (?:acquire|merge|buy))\b/i,
  /^\s+(?:wins|secures|signs|lands)\s+(?:[\w$.,-]+\s+){0,4}(?:contract|deal|agreement)\b/i,
];
const chainAction = /^\s+(?:validators?\s+(?:halt|approve|vote|resume|reject|schedule)|token\s+(?:unlock|burn|issuance)|mainnet\s+(?:upgrade|launch|outage)|staking\s+(?:deposits|withdrawals))\b/i;
function announcements(title: string, crypto: boolean) {
  const found: string[] = [];
  if (!discoveryHeadline(title)) return found;
  for (const match of title.matchAll(/\b[A-Z][A-Z0-9]{1,9}(?=\)?(?:\s|$|[,;]))/g)) {
    const symbol = match[0], id = index.tickers.get(symbol);
    if (!id || (byId.get(id)?.asset === "crypto") !== crypto) continue;
    const before = title.slice(0, match.index), after = title.slice(match.index + symbol.length).replace(/^\)/, "");
    const exchange = /\b(?:NASDAQ|NYSE)\s*:\s*$/i.test(before);
    if (/[/$-]\s*$/.test(before) || (exchange ? crypto : symbol.length < 3 || ordinary.test(symbol))) continue;
    if (exchange && /\b(?:stock split|share repurchase|buyback|merger|acquisition) (?:for|by|of) (?:NASDAQ|NYSE):\s*$/i.test(before)) {
      found.push(id);
      continue;
    }
    if (crypto && /^(?:BTC|ETH|SOL|AVAX|USDT|ZEC|DOGE|HYPE)$/.test(symbol)) continue; // existing alias guards below
    const transfer = /\b(?:halts|freezes|suspends|resumes)\s+$/i.test(before) && /^\s+(?:deposits|withdrawals|trading)\b/i.test(after);
    if (crypto ? chainAction.test(after) || transfer : companyActions.some(action => action.test(after))) found.push(id);
  }
  return found;
}

export function makeReport(title: string, url: string, source: string, published: string | null, now: number, candidates?: string[]): Report | null {
  if (!published || !validTime(published, now) || Date.parse(published) <= now - RETENTION_MS || !title.trim() || title.length > 500 || !source || source.length > 120 || url.length > 1000) return null;
  // An aggregator can republish a social post under its own redirect URL.
  // Match the source only so coverage about Reddit as a company stays eligible.
  if (/^(?:www\.)?reddit(?:\.com)?(?:$|\s+[-·|:]|\s+r\/)/i.test(source.trim())) return null;
  try {
    const u = new URL(url);
    if (!["http:", "https:"].includes(u.protocol) || u.username || u.password) return null;
    if (/(?:^|\.)(?:reddit\.com|redd\.it)\.?$/i.test(u.hostname)) return null;
  } catch { return null; }
  // NASDAQ:NVDA names the issuer, not the exchange operator. Keep the
  // publisher's exact title for deduplication, scoring and attribution.
  const names = title.replace(/\b(?:NASDAQ|NYSE)\s*:\s*/gi, " ")
    .replace(/\b(?:Nasdaq[- ]?(?:100|Composite)|CME_MINI)\b/gi, " ")
    .replace(/(?:[$€£]\s*|\d\.)3M\b/gi, " ")
    .replace(/\bprice targets?\b/gi, " ")
    .replace(/\b[A-Z][A-Z0-9]{2,9}\b/g, code => index.tickers.get(code) === "" ? " " : code);
  const ids = [...new Set([...(candidates ?? []), ...announcements(title, false),
    ...matchAssets(names, index, 4).map(row => row.beat_id)])].filter(id => byId.has(id)).slice(0, 4);
  if (!ids.length) return null;
  return { id: `r_${hash(JSON.stringify([title.trim(), url, source]))}`, title: title.trim(), url, source, published_at: iso(Date.parse(published)), first_seen_at: iso(now), candidates: ids, scores: {} };
}

// Bare crypto symbols are candidates only in crypto feeds and crypto-specific searches.
// XRP and BNB already match catalog labels. Let the longest name win there
// (e.g. BNB Attestation Service). Cashtags and trading pairs use matchAssets.
export function cryptoMentions(title: string): string[] {
  if (title.length > 500) return [];
  const candidates = announcements(title, true);
  // An alias can nominate an asset for Jev, never supply identity by itself.
  // Keep the original headline, including its wording, for the actual judgment.
  const nominate = (ticker: string) => {
    const id = index.tickers.get(ticker);
    if (id && byId.get(id)?.asset === "crypto") candidates.push(id);
  };
  if (/\bXRPL\b/.test(title) && /\b(?:amendments?|validators?|ledger|upgrade|mainnet|halt|outage|transactions?|vot(?:e|es|ing))\b/i.test(title)) nominate("XRP");
  if (/\bether\b/i.test(title) && /\b(?:ETFs?|staking|unstaking|validators?|crypto|blockchain|withdrawals?|treasury|futures)\b/i.test(title)
    && !/\b(?:wrapped|staked|synthetic)\s+ether\b/i.test(title)) nominate("ETH");
  for (const match of title.matchAll(/\b(?:BTC|ETH|SOL|AVAX|USDT|ZEC|DOGE|HYPE)\b/g)) {
    const before = title.slice(0, match.index);
    if (/[/-]\s*$/.test(before)) continue;
    if (match[0] === "ETH" && /^\s+Z[uü]rich\b/i.test(title.slice(match.index + 3))) continue;
    if (match[0] === "ZEC" && /\b(?:elections?|electoral|ballots?|voters?)\b/i.test(title)) continue;
    if (match[0] === "DOGE" && (/\bbaby\s+$/i.test(before)
      || /\b(?:government|federal|agency|agencies|department|white house|taxpayers?)\b/i.test(title))) continue;
    if (match[0] === "HYPE" && !/^\s+(?:tokens?|ETFs?|staking|unlocks?|burns?|buybacks?|perps?|futures)\b/i.test(title.slice(match.index + 4))) continue;
    nominate(match[0]);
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
    { id: "google-stocks", crypto: false, when: "2h", keywords: [
      "stock earnings", "raises guidance", "cuts guidance", "buyback", "merger agreement", "FDA approval",
      "recall", "agrees to acquire", "wins contract", "NASDAQ", "NYSE",
    ] },
    { id: "google-crypto", crypto: true, when: "2h", keywords: [
      "Bitcoin", "Ethereum", "Solana", "XRP", "Dogecoin", "BNB", "Hyperliquid", "Zcash",
      "crypto hack", "token unlock", "crypto ETF", "crypto regulation", "stablecoin", "exchange listing", "protocol upgrade", "token burn",
    ] },
    // Keep all 24 rotating equities. Two groups of twelve leave one of the
    // six searches for ticker-led first-hour reports missing from name searches.
    { id: "google-paired", crypto: true, when: "1h", keywords: [
      "BTC ETF", "BTC withdrawals", "ETH staking", "Ether ETF", "SOL staking", "SOL validators", "XRP Ledger", "XRPL",
      "BNB Chain", "DOGE deposits", "DOGE ETF", "HYPE token", "HYPE staking", "ZEC", "Zcash",
    ] },
    ...[0, 1].map(i => ({ id: `google-stocks-${i + 1}`, crypto: false, when: "2h", keywords: stockNames.slice(i * 12, i * 12 + 12) })),
    { id: "google-coins", crypto: true, when: "2h", keywords: rotate(coins, 8) },
  ];
  // Count source results separately from matches. A healthy request can
  // return nothing recent, or fresh headlines with no tracked asset.
  const timelyChecks = new Set<string>();
  let entries = 0, stockMatches = 0, cryptoMatches = 0;
  function collectItem(check: string, crypto: boolean, title: string, url: string, publisher: string, published: string | null) {
    const age = now - Date.parse(published ?? "");
    if (!(age >= 0 && age < RETENTION_MS)) return [];
    const row = makeReport(title, url, publisher, published, now, crypto ? cryptoMentions(title) : undefined);
    if (age < 3600_000) {
      timelyChecks.add(check);
      entries++;
      for (const id of row?.candidates ?? []) {
        if (byId.get(id)?.asset === "crypto") cryptoMatches++;
        else stockMatches++;
      }
    }
    return row ? [row] : [];
  }
  const googleTasks = queries.map(q => async () => {
    const articles = await searchGoogleNews(q.keywords, { when: q.when, maxAttempts: 1, requestTimeoutMs: 8000 }, request);
    return articles.flatMap(a => collectItem(q.id, q.crypto, a.title, a.url, a.source.title, a.dateTime));
  });
  const feeds = [...CRYPTO_FEEDS, ...MARKET_FEEDS];
  const feedTasks = feeds.map(feed => async () => {
      const response = await request(feed.url, { headers: { Accept: "application/rss+xml, application/xml", "User-Agent": "Rarebird/1.0 (+https://www.rarebird.network)" } });
      if (!response.ok) throw new Error("source_unavailable");
      const xml = await response.text();
      assertFeedXml(xml);
      const crypto = CRYPTO_FEEDS.includes(feed);
      return parseFeed(xml, feed.publisher).flatMap(a => collectItem(feed.id, crypto, a.title, a.url, a.publisher, a.published_at));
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
  if (sources.length) {
    const matches = (n: number, label: string) => `${n} ${label} ${n === 1 ? "match" : "matches"}`;
    notes.push(entries
      ? `First hour across all feeds · ${entries} ${entries === 1 ? "entry" : "entries"} from ${timelyChecks.size} ${timelyChecks.size === 1 ? "check" : "checks"} · ${matches(stockMatches, "stock")} · ${matches(cryptoMatches, "crypto")} before filtering.`
      : "No feed entries published in the past hour were found in the successful checks.");
  }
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
