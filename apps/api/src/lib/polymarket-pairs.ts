import { SEED_BEATS } from "@rarebird/contracts";
import { z } from "zod";
import { boundedFetch } from "./bounded-fetch.js";

const minute = 60_000, hour = 60 * minute;
const assets = ["BTC", "ETH", "SOL"] as const;
const names = { BTC: "Bitcoin", ETH: "Ethereum", SOL: "Solana" };
const topics = assets.map(ticker => ({
  ticker, name: names[ticker], id: SEED_BEATS.find(b => b.asset === "crypto" && b.ticker === ticker)!.beat_id,
}));
const epoch = z.number().int().nonnegative();
const tokenId = z.string().regex(/^[1-9]\d{0,77}$/);
const conditionId = z.string().regex(/^0x[\da-f]{64}$/i);
const track = z.object({
  beat_id: z.string().max(128), ticker: z.enum(assets), condition: conditionId, token: tokenId,
  strike: z.number().positive(), expires: epoch, current: z.boolean(),
  samples: z.array(z.object({ at: epoch, value: z.number().gt(0).lt(100) })).max(8),
});
export const PolymarketPairsSchema = z.object({
  catalog_at: epoch, checked_at: epoch, tracks: z.array(track).max(3),
  // Only for vetoing a previously observed swing during a catalog change or outage.
  retired: z.array(track.pick({ beat_id: true, samples: true })).max(3).optional(),
});
export type PolymarketPairs = z.infer<typeof PolymarketPairsSchema>;
type Track = PolymarketPairs["tracks"][number];

export function prunePolymarketPairs(block: PolymarketPairs | undefined, now: number): PolymarketPairs | undefined {
  if (!block || block.checked_at > now || now - block.checked_at >= 70 * minute || block.catalog_at > now) return;
  const recent = (samples: Track["samples"]) => samples.filter(p => p.at <= now && p.at > now - 70 * minute).slice(-8);
  const retired = block.retired?.map(t => ({ ...t, samples: recent(t.samples) })).filter(t => t.samples.length >= 2);
  return { ...block, retired, tracks: block.tracks.filter(t => t.expires > now && topics.some(a => a.id === t.beat_id && a.ticker === t.ticker))
    .map(t => ({ ...t, current: t.current && now - block.checked_at < 12 * minute,
      samples: recent(t.samples) })) };
}

const eastern = new Intl.DateTimeFormat("en-US", { timeZone: "America/New_York",
  year: "numeric", month: "long", day: "numeric", hour: "2-digit", minute: "2-digit", hourCycle: "h23" });
function dateParts(at: number) {
  return Object.fromEntries(eastern.formatToParts(at).map(p => [p.type, p.value]));
}

// Roll before noon ET to avoid selecting a contract that expires during the next hour.
function targets(now: number) {
  const cutoff = now + 75 * minute;
  const day = dateParts(cutoff);
  const { month, day: date, year } = Number(day.hour) < 12 ? day : dateParts(cutoff + 24 * hour);
  return topics.map(t => ({ ...t, date: `${month} ${date}`, year,
    slug: `${t.name}-above-on-${month}-${date}-${year}`.toLowerCase() }));
}

// Deliberately allow only the known Binance fixing template. A high, touch,
// or different clock can resolve differently even when the titles look alike.
function matchesRule(row: Record<string, unknown>, ticker: string) {
  const pair = ticker + "/USDT", source = "https://www.binance.com/en/trade/" + ticker + "_USDT";
  const rule = `This market will resolve to "Yes" if the Binance 1 minute candle for ${pair} closing at 12:00 in the ET timezone (noon) on the date specified in the title has a final "Close" price higher than the price specified in the title. Otherwise, this market will resolve to "No".`;
  const detail = `The resolution source for this market is Binance, specifically the ${pair} "Close" prices currently available at ${source} with "1m" and "Candles" selected on the top bar. Please note that this market is about the price according to Binance ${pair}, not according to other exchanges or trading pairs. Price precision is determined by the number of decimal places in the source.`;
  const text = typeof row.description === "string" && row.description.trim().replace(/\s+/g, " ");
  return row.resolutionSource === source && (text === rule || text === rule + " " + detail);
}

function pair(input: unknown): unknown[] {
  try {
    const values: unknown = typeof input === "string" ? JSON.parse(input) : input;
    if (Array.isArray(values) && values.length === 2) return values;
  } catch { /* malformed individual market */ }
  return [];
}

function candidate(row: Record<string, unknown>, target: ReturnType<typeof targets>[number], now: number) {
  if (!row || row.active !== true || row.closed !== false || row.archived !== false || row.negRisk !== false ||
      row.acceptingOrders !== true || row.enableOrderBook !== true || !matchesRule(row, target.ticker)) return;
  const question = /^Will the price of (Bitcoin|Ethereum|Solana) be above \$(\d{1,3}(?:,\d{3})*|\d+) on ([A-Z][a-z]+ \d{1,2})\?$/.exec(String(row.question));
  if (!question || question[1] !== target.name || question[3] !== target.date) return;
  const strike = Number(question[2]!.replaceAll(",", "")), expires = Date.parse(String(row.endDate));
  if (!Number.isSafeInteger(strike) || strike <= 0 || !Number.isFinite(expires) || expires <= now || expires % minute) return;
  const date = dateParts(expires);
  if (date.hour !== "12" || date.minute !== "00" || date.year !== target.year || `${date.month} ${date.day}` !== target.date) return;
  const [yes, no] = pair(row.outcomes);
  const [token, other] = pair(row.positionIds ?? row.clobTokenIds);
  if (yes !== "Yes" || no !== "No" || token === other || !tokenId.safeParse(other).success) return;
  if (row.positionIds != null && row.clobTokenIds != null) {
    const [a, b] = pair(row.clobTokenIds);
    if (a !== token || b !== other) return;
  }
  const { bestBid: bid, bestAsk: ask } = row;
  if (typeof bid !== "number" || typeof ask !== "number" || !(bid > 0 && ask < 1 && bid < ask)) return;
  const result = track.safeParse({ beat_id: target.id, ticker: target.ticker, condition: row.conditionId,
    token, strike, expires, current: false, samples: [] });
  // Gamma only ranks strikes. Its displayed prices and rolling changes never enter history.
  if (result.success) return { track: result.data, distance: Math.abs((bid + ask) / 2 - .5) };
}

function sameContract(a: Track, b: Track) {
  return a.beat_id === b.beat_id && a.condition === b.condition && a.token === b.token &&
    a.strike === b.strike && a.expires === b.expires;
}

const noStore = { cache: "no-store" as const, headers: { accept: "application/json" } };
async function discover(fetcher: typeof fetch, previous: Track[], now: number): Promise<Track[]> {
  const wanted = targets(now);
  const url = new URL("https://gamma-api.polymarket.com/events");
  for (const target of wanted) url.searchParams.append("slug", target.slug);
  url.searchParams.set("closed", "false");
  url.searchParams.set("limit", String(wanted.length));
  const response = await fetcher(url, noStore);
  if (!response.ok) throw new Error("catalog_unavailable");
  const events: unknown = await response.json();
  if (!Array.isArray(events) || events.length > wanted.length) throw new Error("invalid_catalog");
  const tracks = wanted.flatMap(target => {
    const matches = events.filter(e => e?.slug === target.slug);
    const event = matches[0];
    if (matches.length !== 1 || event?.active !== true || event.closed !== false || event.archived !== false ||
        event.negRisk === true || !Array.isArray(event.markets) || event.markets.length > 100) return [];
    const choices = [];
    for (const row of event.markets) {
      const match = candidate(row, target, now);
      if (match) choices.push(match);
    }
    const first = choices.sort((a, b) => a.distance - b.distance)[0];
    if (!first) return [];
    const prior = previous.find(t => t.beat_id === target.id);
    const same = prior && choices.find(({track: t}) => sameContract(t, prior));
    // Keep an equally useful strike across hourly catalog checks. Never splice two outcomes.
    const selected = prior && same && same.distance <= first.distance + .05 ? prior : first.track;
    const count = choices.filter(({track: t}) => t.token === selected.token || t.condition === selected.condition || t.strike === selected.strike);
    return count.length === 1 ? [selected] : [];
  });
  return tracks.filter(t => tracks.filter(x => t.condition === x.condition || t.token === x.token).length === 1);
}

const decimal = z.string().regex(/^(?:\d+(?:\.\d+)?|\.\d+)$/).transform(Number).pipe(z.number().finite().positive());
const levels = z.array(z.object({ price: decimal.pipe(z.number().lt(1)), size: decimal })).min(1).max(1000);
const bookSchema = z.object({ neg_risk: z.literal(false), timestamp: z.string().regex(/^\d{13}$/),
  bids: levels, asks: levels });
function sample(track: Track, books: unknown[], now: number) {
  const matches = books.filter(b => b && typeof b === "object" && "asset_id" in b && b.asset_id === track.token);
  const book = matches[0];
  if (matches.length !== 1 || !book || typeof book !== "object" || !("market" in book) || book.market !== track.condition) return;
  const parsed = bookSchema.safeParse(book);
  if (!parsed.success) return;
  const { bids, asks, timestamp } = parsed.data;
  const at = Number(timestamp);
  if (at > now || now - at > minute || at <= (track.samples.at(-1)?.at ?? 0) || now >= track.expires) return;
  const bid = Math.max(...bids.map(b => b.price)), ask = Math.min(...asks.map(a => a.price));
  const depth = (side: typeof bids, best: number) => side.reduce((n, l) => n + (Math.abs(l.price - best) <= .03000001 ? l.size : 0), 0);
  if (ask <= bid || ask - bid > .03000001 || depth(bids, bid) < 100 || depth(asks, ask) < 100) return;
  track.samples = [...track.samples, { at, value: (bid + ask) * 50 }].slice(-8);
  track.current = true;
}

/** One leased batch for all tracked assets. Failure preserves timestamps and never certifies calm. */
export async function collectPolymarketPairs(previous: PolymarketPairs | undefined, clock: () => number,
  fetcher: typeof fetch = fetch): Promise<PolymarketPairs> {
  const now = clock(), prior = prunePolymarketPairs(previous, now);
  const block: PolymarketPairs = prior ?? { catalog_at: 0, checked_at: now, tracks: [] };
  block.checked_at = now;
  for (const t of block.tracks) t.current = false;
  const request = boundedFetch(fetcher, AbortSignal.timeout(8000), 512_000);
  try {
    if (!block.catalog_at || now - block.catalog_at >= hour) {
      block.catalog_at = now;
      const previousTracks = block.tracks;
      // A catalog can change at most hourly. One prior generation suffices for
      // the first-hour news queue. Never compare across this boundary.
      block.tracks = await discover(request, previousTracks, now).catch(() => []);
      block.retired = previousTracks.filter(t => t.samples.length >= 2 && !block.tracks.some(next => sameContract(t, next)))
        .map(({ beat_id, samples }) => ({ beat_id, samples }));
    }
    if (block.tracks.length) {
      const response = await request("https://clob.polymarket.com/books", { ...noStore, method: "POST",
        headers: { "content-type": "application/json" }, body: JSON.stringify(block.tracks.map(t => ({ token_id: t.token }))) });
      if (response.ok) {
        const books: unknown = await response.json();
        if (Array.isArray(books) && books.length <= block.tracks.length) {
          const at = clock();
          for (const t of block.tracks) sample(t, books, at);
        }
      }
    }
  } catch { /* no retry in this run */ }
  block.checked_at = clock();
  return block;
}
