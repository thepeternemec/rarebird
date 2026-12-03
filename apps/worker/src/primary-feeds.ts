import { SEED_BEATS } from "@rarebird/contracts";
import { parseFeed, type CryptoFeedResult } from "./cryptofeeds.js";
import type { ProviderArticle } from "./newsapi.js";

export interface PrimaryFeed {
  id: string;
  publisher: string;
  url: string;
  articleHosts: readonly string[];
  owner: { asset: "equity" | "crypto"; ticker: string; label: string };
}

/**
 * v1, public HTTP-200 XML verified 2026-12-03, no authentication or article fetching.
 * Ethereum's /feed.xml redirects to /en/feed.xml; register the canonical URL because
 * redirects are forbidden at runtime. NVIDIA IR supplies empty descriptions: keep
 * those empty, never manufacture support for an excerpt-dependent judgment.
 * Consumer provenance: primary-feed:v1:<id>: + exact article host + exact owner beat.
 */
export const PRIMARY_FEEDS: readonly PrimaryFeed[] = [
  { id: "bitcoin-core", publisher: "Bitcoin Core", url: "https://bitcoincore.org/en/rss.xml", articleHosts: ["bitcoincore.org"], owner: { asset: "crypto", ticker: "BTC", label: "Bitcoin" } },
  { id: "ethereum-foundation", publisher: "Ethereum Foundation", url: "https://blog.ethereum.org/en/feed.xml", articleHosts: ["blog.ethereum.org"], owner: { asset: "crypto", ticker: "ETH", label: "Ethereum" } },
  { id: "apple-newsroom", publisher: "Apple Newsroom", url: "https://www.apple.com/newsroom/rss-feed.rss", articleHosts: ["www.apple.com"], owner: { asset: "equity", ticker: "AAPL", label: "Apple" } },
  { id: "nvidia-ir", publisher: "NVIDIA Investor Relations", url: "https://investor.nvidia.com/rss/pressrelease.aspx", articleHosts: ["investor.nvidia.com"], owner: { asset: "equity", ticker: "NVDA", label: "NVIDIA" } },
];

const MAX_BYTES = 1_048_576;
const MAX_ITEMS = 12;
const MAX_BUDGET_MS = 20_000;

export function safePrimaryUrl(value: string, hosts: readonly string[]): boolean {
  try {
    const url = new URL(value);
    return value.length <= 2048 && url.protocol === "https:" && !url.username && !url.password
      && !url.port && hosts.includes(url.hostname);
  } catch { return false; }
}

/** Exact catalog tuple, one match only; mapping is a candidate, not accepted identity. */
export function primaryOwnerBeat(feed: PrimaryFeed, beats: readonly { beat_id: string; asset?: string; ticker: string; label: string }[] = SEED_BEATS): string | null {
  const matches = beats.filter(beat => (beat.asset ?? "equity") === feed.owner.asset && beat.ticker === feed.owner.ticker && beat.label === feed.owner.label);
  return matches.length === 1 ? matches[0]!.beat_id : null;
}

/** Race as well as abort so an uncooperative upstream cannot hold the catalog scan. */
async function within<T>(operation: Promise<T>, signal: AbortSignal): Promise<T> {
  if (signal.aborted) throw new Error("primary_feed_deadline");
  let abort!: () => void;
  const stopped = new Promise<never>((_, reject) => {
    abort = () => reject(new Error("primary_feed_deadline"));
    signal.addEventListener("abort", abort, { once: true });
  });
  try { return await Promise.race([operation, stopped]); }
  finally { signal.removeEventListener("abort", abort); }
}

async function fetchPrimaryXml(feed: PrimaryFeed, signal: AbortSignal, fetcher: typeof fetch): Promise<string> {
  // Exact URL registration, not a suffix/hostname-based open proxy.
  if (!PRIMARY_FEEDS.some(registered => registered.id === feed.id && registered.url === feed.url)
    || !safePrimaryUrl(feed.url, [new URL(feed.url).hostname])) throw new Error("unregistered_feed");
  const response = await fetcher(feed.url, {
    redirect: "error", signal,
    headers: { "user-agent": "RarebirdBot/1.0 (+https://www.rarebird.network/docs)", accept: "application/rss+xml, application/atom+xml, application/xml, text/xml" },
  });
  if (!response.ok) throw new Error(`feed HTTP ${response.status}`);
  if (response.redirected || (response.url && response.url !== feed.url)) throw new Error("feed_redirect");
  const contentType = response.headers.get("content-type") ?? "";
  if (!/(?:xml|rss|atom)/i.test(contentType)) throw new Error("feed_not_xml");
  if (Number(response.headers.get("content-length") ?? 0) > MAX_BYTES) throw new Error("feed_response_too_large");
  if (!response.body) throw new Error("feed_empty_body");
  const reader = response.body.getReader();
  const decoder = new TextDecoder();
  let bytes = 0, xml = "";
  try {
    while (true) {
      const chunk = await within(reader.read(), signal);
      if (chunk.done) break;
      bytes += chunk.value.byteLength;
      if (bytes > MAX_BYTES) throw new Error("feed_response_too_large");
      xml += decoder.decode(chunk.value, { stream: true });
    }
    return xml + decoder.decode();
  } finally {
    // Do not wait on a misbehaving stream's cancel promise.
    void reader.cancel().catch(() => {});
    reader.releaseLock();
  }
}

export interface PrimaryFeedOptions {
  persist: (beatId: string, articles: ProviderArticle[]) => Promise<{ inserted: number }>;
  fetcher?: typeof fetch;
  /** Testing may shorten limits, never widen the production ceilings. */
  budgetMs?: number;
  requestTimeoutMs?: number;
  now?: Date;
}

/** Four feeds, two workers, <=12 fresh items/feed, one shared 20s total deadline. */
export async function runPrimaryFeeds(options: PrimaryFeedOptions): Promise<CryptoFeedResult> {
  const budget = Math.min(MAX_BUDGET_MS, Math.max(0, Number.isFinite(options.budgetMs) ? options.budgetMs! : MAX_BUDGET_MS));
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), budget);
  const deadline = Date.now() + budget;
  const publishedNow = (options.now ?? new Date()).getTime();
  const result: CryptoFeedResult = { calls: 0, inserted: 0, feeds: [], byBeat: new Map() };
  let cursor = 0;
  async function worker() {
    while (cursor < PRIMARY_FEEDS.length) {
      const feed = PRIMARY_FEEDS[cursor++]!;
      const row = { id: feed.id, publisher: feed.publisher, items: 0, matched: 0, inserted: 0, error: undefined as string | undefined };
      result.feeds.push(row);
      if (Date.now() >= deadline || controller.signal.aborted) { row.error = "budget_deferred"; continue; }
      const beatId = primaryOwnerBeat(feed);
      if (!beatId) { row.error = "owner_not_unique"; continue; }
      try {
        result.calls++;
        const requestMs = Math.min(8_000, Math.max(1, options.requestTimeoutMs ?? 8_000), deadline - Date.now());
        const signal = AbortSignal.any([controller.signal, AbortSignal.timeout(Math.max(1, requestMs))]);
        const xml = await within(fetchPrimaryXml(feed, signal, options.fetcher ?? fetch), signal);
        // Non-XML error pages and XML entity expansion are never usable source evidence.
        if (!/<(?:rss|feed)\b/i.test(xml) || /<!DOCTYPE|<!ENTITY/i.test(xml)) throw new Error("feed_invalid_xml");
        const items = parseFeed(xml, feed.publisher);
        row.items = items.length;
        const seen = new Set<string>();
        const fresh = items.filter(item => {
          const stamp = new Date(item.published_at ?? "").getTime();
          if (!Number.isFinite(stamp) || stamp < publishedNow - 86_400_000 || stamp > publishedNow
            || !safePrimaryUrl(item.url, feed.articleHosts) || seen.has(item.url)) return false;
          seen.add(item.url);
          return true;
        }).sort((a, b) => b.published_at!.localeCompare(a.published_at!)).slice(0, MAX_ITEMS);
        row.matched = fresh.length;
        if (!fresh.length) continue;
        if (Date.now() >= deadline || controller.signal.aborted) throw new Error("primary_feed_deadline");
        const articles: ProviderArticle[] = fresh.map(item => ({
          uri: `primary-feed:v1:${feed.id}:${item.provider_uri}`, url: item.url, title: item.title,
          body: item.excerpt, lang: "eng", dateTime: item.published_at!, source: { title: feed.publisher },
        }));
        // An already-started database append cannot be canceled by this interface;
        // stop waiting at the global deadline and do not start any subsequent work.
        const written = await within(options.persist(beatId, articles), controller.signal);
        row.inserted = written.inserted;
        result.inserted += written.inserted;
        result.byBeat.set(beatId, { fetched: articles.length, inserted: written.inserted });
      } catch (error) { row.error = (error as Error).message; }
    }
  }
  try { await Promise.all([worker(), worker()]); }
  finally { clearTimeout(timer); }
  result.feeds.sort((a, b) => PRIMARY_FEEDS.findIndex(feed => feed.id === a.id) - PRIMARY_FEEDS.findIndex(feed => feed.id === b.id));
  return result;
}
