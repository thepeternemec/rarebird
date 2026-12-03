import type { CryptoMarketRow, CryptoMarketsPayload, PricesPayload, Sourced } from "@rarebird/contracts";
import { upstreamCache, type CacheReadOptions, type UpstreamCache } from "./market-cache.js";
import { getJson as publicGetJson } from "./market-source.js";

export interface CryptoCatalogPrice {
  readonly beat_id: string;
  readonly label: string;
  readonly ticker: string;
  readonly coingecko_id: string | null;
}

const TTL_MS = 120_000;
const SOURCE_URL = "https://www.coingecko.com";
const finite = (value: unknown): value is number => typeof value === "number" && Number.isFinite(value);
const nullableNumber = (value: unknown) => finite(value) ? value : null;
const fraction = (value: unknown) => finite(value) ? value / 100 : null;

type Dependencies = {
  registry: readonly CryptoCatalogPrice[];
  cache?: Pick<UpstreamCache, "read">;
  getJson?: <T>(url: string) => Promise<T>;
  now?: () => number;
  fallback: (options?: CacheReadOptions) => Promise<Sourced<PricesPayload>>;
};

/** Exact catalog identities only. Each batch is independently cached and single-flight. */
export function createCryptoCatalogMarkets(dependencies: Dependencies) {
  const cache = dependencies.cache ?? upstreamCache;
  const getJson = dependencies.getJson ?? publicGetJson;
  const now = dependencies.now ?? Date.now;
  const registry = dependencies.registry;
  const counts = new Map<string, number>();
  for (const entry of registry) if (entry.coingecko_id) counts.set(entry.coingecko_id, (counts.get(entry.coingecko_id) ?? 0) + 1);
  // A corrupt/colliding registry must never assign one provider quote to two identities.
  const mapped = registry.filter(entry => entry.coingecko_id && /^[a-z0-9][a-z0-9-]{0,99}$/.test(entry.coingecko_id) && counts.get(entry.coingecko_id) === 1);
  const byId = new Map(mapped.map(entry => [entry.coingecko_id!, entry]));
  const unmapped = registry.filter(entry => !entry.coingecko_id || !byId.has(entry.coingecko_id)).map(entry => entry.beat_id);
  const ids = [...byId.keys()].sort();
  const batches: string[][] = [];
  for (let start = 0; start < ids.length; start += 250) batches.push(ids.slice(start, start + 250));

  // UpstreamCache backs off stale refreshes, but not failed cold/noStale reads.
  // Keep failure cooldowns here too, without extending any successful quote's lifetime.
  const failures = new Map<string, { retryAt: number; error: unknown }>();
  let active = 0;
  const waiting: Array<() => void> = [];
  async function limited<T>(load: () => Promise<T>): Promise<T> {
    if (active >= 2) await new Promise<void>(resolve => waiting.push(resolve));
    else active++;
    try { return await load(); }
    finally {
      const next = waiting.shift();
      if (next) next();
      else active--;
    }
  }
  async function guarded<T>(key: string, load: () => Promise<T>): Promise<T> {
    const failed = failures.get(key);
    if (failed && now() < failed.retryAt) throw failed.error;
    try {
      const value = await limited(load);
      failures.delete(key);
      return value;
    } catch (error) {
      failures.set(key, { retryAt: now() + TTL_MS, error });
      throw error;
    }
  }

  function normalize(raw: unknown, entry: CryptoCatalogPrice): CryptoMarketRow | null {
    if (!raw || typeof raw !== "object" || Array.isArray(raw)) return null;
    const coin = raw as Record<string, unknown>;
    if (coin.id !== entry.coingecko_id || typeof coin.name !== "string" || !coin.name.trim()
      || typeof coin.symbol !== "string" || !coin.symbol.trim()) return null;
    for (const field of ["current_price", "market_cap", "total_volume"]) {
      const value = coin[field];
      if (value != null && (!finite(value) || value < 0)) return null;
    }
    for (const field of ["price_change_percentage_1h_in_currency", "price_change_percentage_24h", "price_change_percentage_7d_in_currency"]) {
      if (coin[field] != null && !finite(coin[field])) return null;
    }
    let observed: string | null = null;
    if (coin.last_updated != null) {
      if (typeof coin.last_updated !== "string") return null;
      const timestamp = Date.parse(coin.last_updated);
      if (!Number.isFinite(timestamp) || timestamp > now()) return null;
      observed = new Date(timestamp).toISOString();
    }
    const series = coin.sparkline_in_7d && typeof coin.sparkline_in_7d === "object"
      ? (coin.sparkline_in_7d as { price?: unknown }).price : undefined;
    const sample = Array.isArray(series) && series.length > 1 && series.every(value => finite(value) && value > 0) ? series as number[] : [];
    const pointCount = Math.min(25, sample.length);
    return {
      id: entry.coingecko_id!, beat_id: entry.beat_id,
      // Preserve source presentation; only the exact provider ID establishes identity.
      name: coin.name, symbol: coin.symbol.toUpperCase(),
      rank: finite(coin.market_cap_rank) && Number.isInteger(coin.market_cap_rank) && coin.market_cap_rank > 0 ? coin.market_cap_rank : null,
      icon_url: typeof coin.image === "string" && /^https:\/\/(?:coin-images|assets)\.coingecko\.com\//.test(coin.image) ? coin.image : null,
      price_usd: nullableNumber(coin.current_price), market_cap_usd: nullableNumber(coin.market_cap), volume_24h_usd: nullableNumber(coin.total_volume),
      change_1h: fraction(coin.price_change_percentage_1h_in_currency), change_24h: fraction(coin.price_change_percentage_24h), change_7d: fraction(coin.price_change_percentage_7d_in_currency),
      sparkline_7d: Array.from({ length: pointCount }, (_, index) => sample[Math.round(index * (sample.length - 1) / (pointCount - 1))]!),
      observed_at: observed,
    };
  }

  return async function cryptoCatalogMarkets(options?: CacheReadOptions): Promise<Sourced<CryptoMarketsPayload>> {
    const results = await Promise.all(batches.map(async batch => {
      const key = `prices:catalog:usd:${batch.join(",")}`;
      try {
        const cached = await cache.read(key, TTL_MS, () => guarded(key, async () => {
          const raw = await getJson<unknown>("https://api.coingecko.com/api/v3/coins/markets?vs_currency=usd&ids=" + encodeURIComponent(batch.join(","))
            + "&per_page=250&page=1&sparkline=true&price_change_percentage=1h,24h,7d");
          if (!Array.isArray(raw)) throw new Error("CoinGecko returned malformed catalog markets");
          const requested = new Set(batch);
          const seen = new Set<string>();
          const duplicates = new Set<string>();
          const rows = new Map<string, CryptoMarketRow>();
          for (const value of raw) {
            const id = value && typeof value === "object" ? (value as { id?: unknown }).id : undefined;
            if (typeof id !== "string" || !requested.has(id)) continue;
            if (seen.has(id)) { duplicates.add(id); continue; }
            seen.add(id);
            const row = normalize(value, byId.get(id)!);
            if (row) rows.set(id, row);
          }
          for (const id of duplicates) rows.delete(id);
          return [...rows.values()];
        }), options);
        return { batch, cached };
      } catch { return { batch, cached: null }; }
    }));
    const unavailable = results.filter(result => !result.cached).flatMap(result => result.batch.map(id => byId.get(id)!.beat_id));
    const missing: string[] = [];
    let assets: CryptoMarketRow[] = [];
    const fetchTimes: number[] = [];
    for (const { batch, cached } of results) {
      if (!cached) continue;
      fetchTimes.push(cached.fetchedAt);
      const present = new Set(cached.value.map(row => row.id));
      missing.push(...batch.filter(id => !present.has(id)).map(id => byId.get(id)!.beat_id));
      assets.push(...cached.value.map(row => ({ ...row, fetched_at: new Date(cached.fetchedAt).toISOString() })));
    }
    let coverage: CryptoMarketsPayload["coverage"] = "catalog";
    let ttlMs = TTL_MS;
    if (fetchTimes.length === 0) {
      const key = "prices:catalog:fallback";
      const cached = await cache.read(key, TTL_MS, () => guarded(key, () => dependencies.fallback(options)), options);
      const snapshot = cached.value;
      const snapshotTime = Date.parse(snapshot.fetched_at);
      ttlMs = snapshot.ttl_seconds * 1000;
      // The fallback itself can have come from an older basket cache. The wrapper's
      // insertion time must not turn that old source read into fresh/noStale data.
      if (!Number.isFinite(snapshotTime) || snapshotTime > now()
        || (options?.noStale && (snapshot.freshness.status !== "fresh" || now() - snapshotTime >= ttlMs))) {
        throw new Error("CoinGecko fallback has no fresh snapshot");
      }
      fetchTimes.push(snapshotTime);
      coverage = "tracked_basket";
      assets = snapshot.data.assets.flatMap(asset => {
        const entry = byId.get(asset.id);
        if (!entry) return [];
        const row = normalize({ id: asset.id, name: asset.name, symbol: asset.symbol, current_price: asset.price_usd,
          market_cap: asset.market_cap_usd, total_volume: asset.volume_24h_usd,
          price_change_percentage_24h: asset.change_24h == null ? null : asset.change_24h * 100, last_updated: asset.observed_at }, entry);
        return row ? [{ ...row, fetched_at: snapshot.fetched_at }] : [];
      });
    }
    assets.sort((a, b) => (a.rank ?? Infinity) - (b.rank ?? Infinity) || a.id.localeCompare(b.id));
    const fetchedAt = Math.min(...fetchTimes);
    const ageMs = Math.max(0, now() - fetchedAt);
    return {
      source: "coingecko", source_url: SOURCE_URL, fetched_at: new Date(fetchedAt).toISOString(), ttl_seconds: ttlMs / 1000,
      freshness: { status: ageMs >= ttlMs ? "stale" : "fresh", age_seconds: Math.round(ageMs / 1000),
        refresh_in_seconds: Math.max(0, Math.round((ttlMs - ageMs) / 1000)), upstream_cadence: "about once a minute" },
      data: { coverage, assets, catalog_coverage: { total: registry.length, mapped: mapped.length, returned: assets.length,
        quoted: assets.filter(row => row.price_usd !== null).length, unmapped: [...unmapped], missing, unavailable } },
    };
  };
}
