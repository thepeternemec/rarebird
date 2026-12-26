import { targetForKalshi, targetSeries, targetTickers } from "./kalshi-targets.js";
import { z } from "zod";
import { boundedFetch } from "./bounded-fetch.js";
import { cryptoTargets, CryptoQuoteSchema, currentCryptoQuote, directionRule, gammaDirections, pairDirections,
  directionBooks, uncachedOdds, type DirectionCatalog, type CryptoQuote } from "./kalshi-crypto.js";

const lifetime = 12 * 60_000;
export const KALSHI_MAX_BYTES = 48_000;
const series = [
  { id: "KXFEDDECISION", path: "fed-meeting" },
  { id: "KXBTCD", path: "bitcoin-price" },
] as const;
const iso = (ms: number) => new Date(ms).toISOString();
const ticker = z.string().regex(/^[A-Z0-9][A-Z0-9.-]{1,99}$/);
const instant = z.string().datetime({ offset: true });
const cents = z.number().finite().gt(0).lt(100);
const marketSchema = z.object({
  ticker, event_ticker: ticker, title: z.string().trim().min(1).max(400),
  yes_sub_title: z.string().trim().min(1).max(240),
  rules_primary: z.string().trim().min(1).max(2000), rules_secondary: z.string().trim().max(2000),
  yes_bid: cents, yes_ask: cents, observed_at: instant, close_time: instant, valid_until: instant,
  href: z.string().max(350).regex(/^https:\/\/kalshi\.com\/markets\/[a-z0-9-]+\/[a-z0-9-]+\/[a-z0-9.-]+(?:\?op_market_ticker=[A-Z0-9.-]+)?$/),
}).refine(m => m.yes_bid < m.yes_ask && m.ticker.startsWith(m.event_ticker + "-"));
export const KalshiSnapshotSchema = z.object({
  status: z.enum(["partial", "empty", "unavailable"]), generated_at: instant, valid_until: instant,
  markets: z.array(marketSchema).max(48),
  crypto: z.array(CryptoQuoteSchema).max(8).optional(),
});
export type KalshiSnapshot = z.infer<typeof KalshiSnapshotSchema>;
type Market = KalshiSnapshot["markets"][number];

// Also requires explicit operator opt-in in deployment-mode.json on the cron and read paths.
export function kalshiEnabled() {
  const env = process.env;
  return env.VERCEL_ENV === "production" && env.RAREBIRD_PIPELINE_ENABLED === "true"
    && env.RAREBIRD_LOW_USAGE === "true" && env.RAREBIRD_KALSHI_ENABLED !== "false";
}

export function pruneKalshi(input: KalshiSnapshot | undefined, now: number): KalshiSnapshot | undefined {
  if (!input || !(Date.parse(input.generated_at) <= now && now < Date.parse(input.valid_until)
    && now < Date.parse(input.generated_at) + lifetime)) return;
  const markets = input.markets.filter(m => Date.parse(m.observed_at) <= now && now < Date.parse(m.observed_at) + lifetime
    && now < Date.parse(m.valid_until) && now < Date.parse(m.close_time));
  const crypto = input.crypto?.filter(row => currentCryptoQuote(row, now));
  if (input.status === "partial" && !markets.length && !crypto?.length) return;
  return { ...input, markets, ...(crypto ? { crypto } : {}) };
}

function quote(raw: unknown) {
  // Fixed-point dollar fields only. An absent side must never turn into 0 or 100.
  return typeof raw === "string" && /^0\.\d{1,4}$/.test(raw) ? Math.round(Number(raw) * 10_000) / 100 : NaN;
}

function hasSize(value: unknown) {
  return typeof value === "string" && /^\d{1,15}(?:\.\d{1,4})?$/.test(value) && Number(value) > 0;
}

async function batch(source: typeof series[number] | null, fetcher: typeof fetch, clock: () => number,
  targets?: ReturnType<typeof cryptoTargets>, cadenceSeconds = 60) {
  const tickers = targets?.map(t => t.ticker) ?? targetTickers;
  const filter = source ? "status=open&series_ticker=" + source.id + "&limit=100" : "tickers=" + tickers.join(",");
  // Use one query per observation window. A cached ticker-only response can outlive a quote.
  const active = targets ? "&min_close_ts=" + Math.floor(clock() / (cadenceSeconds * 1000)) * cadenceSeconds : "";
  const res = await fetcher("https://external-api.kalshi.com/trade-api/v2/markets?" + filter + active, uncachedOdds);
  if (!res.ok) { await res.body?.cancel(); throw new Error("kalshi_unavailable"); }
  const time = clock();
  const stamp = res.headers.get("date");
  const observed = stamp ? Date.parse(stamp) : time;
  if (!(observed <= time && time - observed < lifetime)) throw new Error("kalshi_time");
  const payload = await res.json() as { markets?: unknown[] };
  if (!Array.isArray(payload?.markets) || (targets && payload.markets.length > targets.length)) throw new Error("kalshi_shape");
  const seen = new Set<string>(), duplicate = new Set<string>(), rows: Market[] = [];
  for (const raw of payload.markets.slice(0, 100)) {
    if (!raw || typeof raw !== "object") continue;
    const m = raw as Record<string, unknown>;
    if (typeof m.event_ticker !== "string" || typeof m.ticker !== "string") continue;
    const direction = targets?.find(t => t.ticker === m.ticker);
    const venue = targets ? direction : source ?? targetSeries(m.ticker, m.event_ticker);
    if (!venue) continue;
    if (seen.has(m.ticker)) { duplicate.add(m.ticker); continue; }
    seen.add(m.ticker);
    if (!m.event_ticker.startsWith(venue.id + "-") || (direction && (!stamp || !directionRule(m, direction)))) continue;
    if (m.status !== "active" || m.market_type !== "binary" || m.result || m.mve_collection_ticker
      || !(typeof m.open_time === "string" && Date.parse(m.open_time) <= observed)
      || !(typeof m.close_time === "string" && Date.parse(m.close_time) > time)
      || !hasSize(m.yes_bid_size_fp) || !hasSize(m.yes_ask_size_fp)
      || typeof m.notional_value_dollars !== "string" || !/^1(?:\.0{1,4})?$/.test(m.notional_value_dollars)) continue;
    const row = marketSchema.safeParse({
      ticker: m.ticker, event_ticker: m.event_ticker, title: m.title, yes_sub_title: m.yes_sub_title,
      rules_primary: m.rules_primary, rules_secondary: m.rules_secondary ?? "",
      observed_at: iso(observed), close_time: m.close_time,
      valid_until: iso(Math.min(Date.parse(m.close_time), observed + lifetime)),
      yes_bid: quote(m.yes_bid_dollars), yes_ask: quote(m.yes_ask_dollars),
      href: "https://kalshi.com/markets/" + venue.id.toLowerCase() + "/" + venue.path + "/" +
        m.event_ticker.toLowerCase() + "?op_market_ticker=" + m.ticker,
    });
    if (row.success && (source || direction || targetForKalshi(row.data))) rows.push(row.data);
  }
  return rows.filter(m => !duplicate.has(m.ticker))
    .sort((a, b) => Date.parse(a.close_time) - Date.parse(b.close_time)
      || Math.abs(a.yes_bid + a.yes_ask - 100) - Math.abs(b.yes_bid + b.yes_ask - 100))
    .slice(0, source ? 16 : tickers.length);
}

// Restricted to the already verified active symbols. Recheck settlement rules on every response.
export async function sampleDirectionQuotes(start: number, tickers: string[], read: typeof fetch, clock = Date.now) {
  const targets = cryptoTargets(clock()).filter(t => t.start === start && tickers.includes(t.ticker));
  if (!targets.length) return [];
  const books = await batch(null, read, clock, targets, 5);
  return books.map(b => ({ symbol: targets.find(t => t.ticker === b.ticker)!.symbol,
    bid: b.yes_bid, ask: b.yes_ask, at: Date.parse(b.observed_at) }));
}

/** Only the current quarter. These settle on different indices and stay out of identical-Yes matches. */
export async function collectCryptoOdds(clock: () => number, fetcher: typeof fetch = fetch,
  prior?: DirectionCatalog): Promise<{ crypto: CryptoQuote[]; catalog?: DirectionCatalog }> {
  const read = boundedFetch(fetcher, AbortSignal.timeout(5000), 350_000);
  const now = clock(), targets = cryptoTargets(now);
  // One lookup per quarter when complete. Recheck partial coverage at five-minute boundaries.
  const cached = prior?.start === targets[0]!.start
    && (prior.contracts.length === targets.length || Math.floor(now / 60_000) % 5 !== 0) ? prior : undefined;
  const kalshi = batch(null, read, clock, targets).catch(() => []);
  const catalog = cached ?? await gammaDirections(targets, read, clock).catch(() => undefined);
  const books = catalog ? await directionBooks(catalog, read).catch(() => []) : [];
  const quotes = await kalshi;
  return { crypto: catalog ? pairDirections(targets, quotes, catalog, books, clock()) : [], catalog };
}

/** Three Kalshi reads for the main snapshot. */
export async function collectKalshi(clock: () => number, fetcher: typeof fetch = fetch): Promise<KalshiSnapshot> {
  const read = boundedFetch(fetcher, AbortSignal.timeout(5000), 350_000);
  const batches = await Promise.allSettled([...series, null].map(s => batch(s, read, clock)));
  const now = clock();
  const markets: Market[] = [];
  let bytes = 256;
  // Deal one book per topic per round, so an active series cannot use the entire byte budget.
  const groups = new Map<string, Market[]>();
  for (const result of batches) {
    if (result.status !== "fulfilled") continue;
    for (const m of result.value) {
      const key = m.event_ticker.split("-")[0]!;
      if (!groups.has(key)) groups.set(key, []);
      groups.get(key)!.push(m);
    }
  }
  for (let i = 0; i < 16; i++) {
    for (const group of groups.values()) {
      if (markets.length === 48) break;
      const m = group[i];
      if (!m || Date.parse(m.valid_until) <= now) continue;
      const size = Buffer.byteLength(JSON.stringify(m)) + 1;
      if (bytes + size > KALSHI_MAX_BYTES) continue;
      bytes += size;
      markets.push(m);
    }
  }
  const deadlines = markets.map(m => Date.parse(m.valid_until));
  return { status: deadlines.length ? "partial" : batches.some(r => r.status === "rejected") ? "unavailable" : "empty",
    generated_at: iso(now), valid_until: iso(deadlines.length ? Math.max(...deadlines) : now + lifetime),
    markets };
}
