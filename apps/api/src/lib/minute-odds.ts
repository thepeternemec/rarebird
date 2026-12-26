import { z } from "zod";
import { blobConflict, VercelObjectStore, type ObjectStore } from "./blob-memory.js";
import { collectCryptoOdds, kalshiEnabled } from "./kalshi.js";
import { cryptoTargets, CryptoQuoteSchema, currentCryptoQuote, DirectionCatalog } from "./kalshi-crypto.js";

const path = "rarebird/v1/crypto-odds.json";
const bucket = (now: number) => Math.floor(now / 60_000);
const snapshot = z.object({
  generated_at: z.string().datetime(),
  crypto: z.array(CryptoQuoteSchema).max(8),
});
const state = z.object({ minute: z.number().int().nonnegative(), snapshot: snapshot.nullable(), catalog: DirectionCatalog.optional(), stream: z.literal(true).optional() });
type Snapshot = z.infer<typeof snapshot>;
type Mode = { landingOnly: boolean; kalshi: boolean; polymarketPairs: boolean; minuteOdds: boolean; liveOdds?: boolean };

export function minuteOddsEnabled(mode: Mode) {
  return !mode.landingOnly && mode.minuteOdds === true && mode.kalshi === true && mode.polymarketPairs === true
    && kalshiEnabled() && process.env.RAREBIRD_POLYMARKET_PAIRS !== "false"
    && process.env.RAREBIRD_CRYPTO_ODDS_ENABLED !== "false";
}

export function streamEnabled(mode: Mode) {
  return minuteOddsEnabled(mode) && mode.liveOdds === true && !!process.env.CRON_SECRET
    && process.env.RAREBIRD_CRYPTO_STREAM_ENABLED !== "false";
}

function current(saved: Snapshot | null, now: number): Snapshot | null {
  if (!saved) return null;
  const at = Date.parse(saved.generated_at);
  if (!(at <= now && now - at < 90_000)) return null;
  const crypto = saved.crypto.filter(q => Date.parse(q.observed_at) <= at && currentCryptoQuote(q, now));
  return crypto.length ? { generated_at: saved.generated_at, crypto } : null;
}

function strong(etag: string) {
  if (!etag || etag.startsWith("W/")) throw new Error("weak_storage_etag");
  return etag;
}

export async function readMinuteOdds(store: ObjectStore = new VercelObjectStore(), clock = Date.now) {
  const row = await store.read(path);
  return row ? current(state.parse(JSON.parse(row.text)).snapshot, clock()) : null;
}

// The authenticated cron grants one short-lived window. Public clients never supply IDs.
export async function readStreamWindow(store: ObjectStore, clock = Date.now) {
  const row = await store.read(path);
  if (!row) return null;
  const { snapshot, catalog, stream } = state.parse(JSON.parse(row.text));
  const now = clock(), saved = current(snapshot, now);
  if (!stream || !saved || !catalog) return null;
  const targets = cryptoTargets(now).flatMap(t => {
    const contract = catalog.contracts.find(c => c.symbol === t.symbol);
    const quote = saved.crypto.find(q => q.symbol === t.symbol);
    if (!contract || catalog.start !== t.start || !quote || Date.parse(quote.open_time) !== t.start
      || quote.poly_href !== "https://polymarket.com/event/" + t.slug
      || !quote.kalshi_href.endsWith("?op_market_ticker=" + t.ticker)) return [];
    return [{ ...contract, ticker: t.ticker }];
  });
  return targets.length ? { start: catalog.start, targets } : null;
}

// A single, small object holds the last good quotes and the reserved UTC minute.
// Acquiring it before either provider request caps attempts even on duplicate delivery.
// Publishing against the reservation ETag prevents a delayed writer replacing a newer minute.
export async function runMinuteOdds(mode: Mode, store: ObjectStore = new VercelObjectStore(),
  clock = Date.now, collect = (time: () => number, prior?: DirectionCatalog) => collectCryptoOdds(time, fetch, prior)) {
  if (!minuteOddsEnabled(mode)) return { status: "disabled" };
  const minute = bucket(clock());
  const row = await store.read(path);
  const old = row && state.parse(JSON.parse(row.text));
  if ((old && old.minute >= minute) || bucket(clock()) !== minute) return { status: "skipped" };
  const previous = current(old?.snapshot ?? null, clock());
  try {
    const etag = strong(await store.write(path, JSON.stringify({ minute, snapshot: previous, catalog: old?.catalog, stream: old?.stream }),
      row ? strong(row.etag) : null, 1));
    if (bucket(clock()) !== minute) return { status: "skipped" };
    const { crypto, catalog } = await collect(clock, old?.catalog);
    const now = clock();
    if (bucket(now) !== minute) return { status: "superseded" };
    const next = current(snapshot.parse({ generated_at: new Date(now).toISOString(), crypto }), now);
    if (!next) return { status: "unavailable" };
    await store.write(path, JSON.stringify({ minute, snapshot: next, catalog, stream: streamEnabled(mode) || undefined }), etag, 1);
    return { status: "published", generated_at: next.generated_at, quotes: next.crypto.length };
  } catch (error) {
    if (blobConflict(error)) return { status: "superseded" };
    throw error;
  }
}
