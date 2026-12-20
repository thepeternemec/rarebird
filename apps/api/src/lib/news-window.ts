import { CRYPTO_CATALOG_PRICES, SEED_BEATS, type EarlyPairing, type PriceWatch, type SampleWatch } from "@rarebird/contracts";
import { HYPERLIQUID_OBSERVATION_MS, hyperliquidWorkspaceSnapshot, privatePairMarks } from "./hyperliquid.js";
import type { Memory } from "./memory.js";

export type Reaction = "paired" | "price_only" | "unknown" | "moved";
export type NewsWindow = {
  (beat: string, published: string): Reaction;
  pairing(beat: string, published: string): EarlyPairing | undefined;
  priceWatch(beat: string, published: string): PriceWatch | undefined;
  sampleWatch(beat: string, published: string): SampleWatch | undefined;
  minuteCoverage(): string | undefined;
};
type Sample = { at: number; value: number };
const minute = 60_000;
const maxGap = HYPERLIQUID_OBSERVATION_MS;
const catalog = new Map(SEED_BEATS.map(b => [b.beat_id, b]));
const coinIds = new Map(CRYPTO_CATALOG_PRICES.map(c => [c.beat_id, c.coingecko_id]));

// Require the last sample to be the exact quote collected by this run.
// A retained quote, midpoint or previous session close cannot prove a quiet window.
function sampleSource(memory: Memory, id: string, end: Sample, batchStart: number, now: number): SampleWatch["source"] | undefined {
  const q = memory.quotes[id], asset = catalog.get(id);
  if (!asset || !q || q.beat_id !== id || q.symbol !== asset.ticker || Date.parse(q.observed_at) !== end.at ||
    q.price !== end.value || !(Date.parse(q.collected_at) >= batchStart && Date.parse(q.collected_at) <= now)) return;
  if (asset.asset === "crypto") {
    if (q.provider === "coingecko" && q.kind === "reference_price" && q.provider_id && q.provider_id === coinIds.get(id)) return "coingecko";
    return;
  }
  if ((asset.asset ?? "equity") !== "equity" || q.provider !== "alpaca" || (q.kind !== "trade" && q.kind !== "minute_close")) return;
  return q.feed === "iex" ? "alpaca_iex" : q.feed === "sip" ? "alpaca_sip" : undefined;
}

// Bound the interval with the last point at or before publication and a fresh
// later point. A post-only series can reveal a move but cannot establish calm.
// Check every saved observation, including a spike that subsequently reversed.
function measure(points: Sample[], published: number, now: number, odds = false) {
  const relevant = points.filter(p => p.at >= published - maxGap && p.at <= now && p.value > 0 && Number.isFinite(p.value));
  const anchor = relevant.filter(p => p.at <= published).at(-1) ?? relevant[0];
  const last = relevant.at(-1);
  if (!anchor || !last || last.at <= published || last.at - anchor.at < minute) return "unknown";
  let min = anchor.value, max = anchor.value, previous = anchor.at, count = 1, excursion = 0;
  let complete = anchor.at <= published && last.at - published >= minute && now - last.at < maxGap;
  for (const point of relevant) {
    if (point.at <= anchor.at) continue;
    if (point.at - previous > maxGap) complete = false;
    previous = point.at;
    min = Math.min(min, point.value);
    max = Math.max(max, point.value);
    count++;
    excursion = odds ? max - min : (max - min) / anchor.value * 100;
    if (excursion >= (odds ? 2 : .5) - 1e-8) return "moved";
  }
  return complete ? { from: anchor.at, through: last.at, count, excursion } : "unknown";
}

function change(points: Sample[], published: number, now: number, odds = false) {
  const result = measure(points, published, now, odds);
  return typeof result === "string" ? result : "quiet";
}

// All the observations in the window need a contemporaneous price from one
// source. Never pair two timestamps on opposite sides of the headline.
function alignedPrices(odds: Sample[], prices: Sample[], published?: number, closes = false) {
  const aligned: Sample[] = [];
  for (const quote of odds) {
    // A trade bar is only known at its close. At an exact boundary use that
    // close, never the previous one or the end of a still-open minute.
    const sameSide = (p: Sample) => published === undefined || (p.at <= published) === (quote.at <= published);
    const price = closes
      ? prices[Math.floor((quote.at - prices[0]!.at) / minute)]
      : prices.find(p => Math.abs(p.at - quote.at) <= minute && sameSide(p));
    if (!price || !sameSide(price) || price.at <= (aligned.at(-1)?.at ?? 0)) return [];
    aligned.push(price);
  }
  return aligned;
}

function synchronized(odds: Sample[], prices: Sample[], published: number, now: number, closes = false) {
  const start = odds.filter(p => p.at <= published).length - 1;
  if (start < 0) return;
  const aligned = alignedPrices(odds.slice(start), prices, published, closes);
  if (change(aligned, published, now) === "quiet") return Math.min(odds.at(-1)!.at, aligned.at(-1)!.at);
}

/** One read of the already collected market data per worker run. Prices on
 * different venues never form a return. Rolling odds changes cannot substitute
 * for dated observations of the same outcome, strike, side and expiry. */
export function newsWindow(memory: Memory, now: number, options: {
  batchStart?: number; onCoverage?: (note: string) => void;
} = {}): NewsWindow {
  const { batchStart = 0, onCoverage } = options;
  const snapshot = hyperliquidWorkspaceSnapshot(memory.hyperliquid, now);
  const perps = new Map(snapshot?.perps.map(p => [p.beat_id, p.mark_history?.map(row =>
    ({ at: Date.parse(row.observed_at), value: row.mark_price })) ?? []]));
  for (const [beat, marks] of privatePairMarks(memory.hyperliquid, now)) perps.set(beat, marks);
  // Snapshot validation already checks the exact asset, positive closes,
  // receipt time, and final boundary. Require the complete hour as well.
  // Never splice a trade close into a series of marks or reference prices.
  const trades = new Map<string, { points: Sample[]; current: boolean }>();
  const tickers: string[] = [];
  for (const p of snapshot?.perps ?? []) {
    const bars = p.minute_closes;
    if (bars?.closes.length !== 61) continue;
    const points = bars.closes.map((value, i) => ({ at: bars.start + i * minute, value }));
    const current = Date.parse(p.observed_at) >= batchStart && now - points.at(-1)!.at < maxGap;
    trades.set(p.beat_id, { points, current });
    if (current) tickers.push(p.ticker);
  }
  // classify() is memoized by asset and publication, shared by both queues.
  let checked = 0, moved = 0;
  function minuteCoverage() {
    if (!tickers.length) return;
    return `One-minute price checks · ${tickers.join(", ")} · ${checked} news ${checked === 1 ? "window" : "windows"} checked · ${moved} reached a 0.5% range. Odds are sampled every 10 minutes.`;
  }
  const books = (snapshot?.contracts ?? []).flatMap(c => {
    if (c.rule.settlement_kind !== "mark" || !c.quote || c.quote.thin_book.active || !c.quote_history?.length) return [];
    const marks = perps.get(c.beat_id) ?? [];
    const series = memory.hyperliquid!.observations[c.rule_hash] ?? [];
    const valid = c.quote_history.filter(row => {
      const match = series.find(q => q.observed_at === row.observed_at && q.rule_hash === c.rule_hash);
      return match && Number(match.ask) - Number(match.bid) <= .03000001
        && marks.some(p => p.at === Date.parse(row.mark_observed_at) && p.value === row.mark_price);
    });
    if (valid.at(-1) !== c.quote_history.at(-1)) return [];
    const received = series.at(-1)?.received_at;
    const current = !!received && Date.parse(received) >= batchStart;
    return [{ beat: c.beat_id, current, expires: Date.parse(c.expiry), paired: valid, times: series.filter(q => q.rule_hash === c.rule_hash).map(q => Date.parse(q.observed_at)) }];
  });
  const references = (id: string) => (memory.samples[id] ?? []).map(([at, value]) => ({ at, value }));
  const poly = (memory.polymarket?.tracks ?? []).filter(t => (t.opens ?? 0) <= now);
  const updated = (memory.polymarket?.checked_at ?? 0) >= batchStart;
  if (memory.polymarket && onCoverage) {
    const fresh = poly.filter(t => updated && t.current && t.expires > now && now - (t.samples.at(-1)?.at ?? 0) < maxGap);
    const consecutive = (rows: Sample[]) => {
      const [a, b] = rows;
      return a && b && b.at - a.at >= minute && b.at - a.at <= maxGap && now - b.at < maxGap;
    };
    const paired = fresh.filter(t => {
      const odds = t.samples.slice(-2);
      if (!consecutive(odds)) return false;
      const bars = trades.get(t.beat_id);
      return [perps.get(t.beat_id) ?? [], references(t.beat_id)].some(prices => consecutive(alignedPrices(odds, prices)))
        || (bars?.current && consecutive(alignedPrices(odds, bars.points, undefined, true)));
    });
    const describe = (rows: typeof poly) => [...new Set(rows.map(t => t.ticker))].join(", ") || "none";
    onCoverage(`Polymarket · Fresh books ${describe(fresh)} · Two price-aligned samples ${describe(paired)}.`);
  }
  const classify = (beat: string, timestamp: string): Exclude<Reaction, "paired"> | EarlyPairing | PriceWatch | SampleWatch => {
    const published = Date.parse(timestamp);
    if (!Number.isFinite(published) || published >= now) return "unknown";
    const prices = references(beat);
    const reference = measure(prices, published, now);
    const perp = change(perps.get(beat) ?? [], published, now);
    const bars = trades.get(beat);
    // Inspect the entire path from the close at or just before publication.
    // Reversals between book samples disqualify an otherwise quiet pair.
    const path = bars && measure(bars.points, published, now);
    if (bars?.current && path !== "unknown") {
      checked++;
      if (path === "moved") moved++;
    }
    if (reference === "moved" || perp === "moved" || path === "moved") return "moved";
    const quiet = bars?.current && typeof path === "object" ? path : undefined;
    const venues = new Set<EarlyPairing["venues"][number]>();
    let observed = now, until = published + 3600_000;
    function record(venue: EarlyPairing["venues"][number], at: number, expires: number) {
      venues.add(venue);
      observed = Math.min(observed, at);
      until = Math.min(until, expires, at + maxGap);
    }
    for (const old of memory.polymarket?.retired ?? []) {
      if (old.beat_id === beat && change(old.samples, published, now, true) === "moved") return "moved";
    }
    for (const t of poly) {
      if (t.beat_id !== beat) continue;
      const odds = change(t.samples, published, now, true);
      // A missed batch cannot certify calm, but a recorded swing still counts.
      if (odds === "moved") return "moved";
      if (!updated || !t.current || t.expires <= now || odds !== "quiet") continue;
      const at = (perp === "quiet" ? synchronized(t.samples, perps.get(beat)!, published, now) : undefined)
        ?? (typeof reference === "object" ? synchronized(t.samples, prices, published, now) : undefined)
        ?? (quiet && bars ? synchronized(t.samples, bars.points, published, now, true) : undefined);
      if (at !== undefined) record("polymarket", at, t.expires);
    }
    for (const book of books) {
      if (book.beat !== beat) continue;
      const odds = change(book.paired.map(p => ({ at: Date.parse(p.observed_at), value: p.midpoint_cents })), published, now, true);
      if (odds === "moved") return "moved";
      if (!book.current) continue;
      // A synchronized pair straddling publication is not a before/after pair.
      const aligned = book.paired.filter(p => (Date.parse(p.observed_at) <= published) === (Date.parse(p.mark_observed_at) <= published));
      const mark = change(aligned.map(p => ({ at: Date.parse(p.mark_observed_at), value: p.mark_price })), published, now);
      const start = book.times.filter(t => t <= published).at(-1);
      const complete = start !== undefined && book.times.every(t =>
        t < start || aligned.some(p => Date.parse(p.observed_at) === t));
      if (complete && odds === "quiet" && mark === "quiet") {
        const last = aligned.at(-1)!;
        record("hyperliquid", Math.min(Date.parse(last.observed_at), Date.parse(last.mark_observed_at)), book.expires);
      }
    }
    if (quiet) until = Math.min(until, quiet.through + maxGap);
    const minute_prices = quiet && {
      source: "hyperliquid_perp" as const, from: new Date(quiet.from).toISOString(),
      through: new Date(quiet.through).toISOString(), count: quiet.count, range_percent: quiet.excursion,
    };
    if (until > now) {
      const valid_until = new Date(until).toISOString();
      if (venues.size) return { ...(minute_prices ? { minute_prices } : {}),
        venues: [...venues], observed_at: new Date(observed).toISOString(), valid_until };
      // All price and odds vetoes above still apply. Incomplete odds are unknown.
      if (minute_prices) return { minute_prices, valid_until };
      // Reuse the full path only after the price and both venue vetoes.
      // These timestamps are irregular and do not imply continuous coverage.
      if (typeof reference === "object" && reference.from < published) {
        const source = sampleSource(memory, beat, prices.at(-1)!, batchStart, now);
        const observations = prices.filter(p => p.at >= reference.from).map(p => new Date(p.at).toISOString());
        if (source && observations.length === reference.count) return {
          beat_id: beat, source, observations, range_percent: reference.excursion,
          valid_until: new Date(Math.min(until, reference.through + maxGap)).toISOString(),
        };
      }
    }
    return quiet || typeof reference === "object" || perp === "quiet" ? "price_only" : "unknown";
  };
  // Both queues and saved, already-scored discoveries share the very same decision.
  const cache = new Map<string, ReturnType<typeof classify>>();
  const inspect = (beat: string, published: string) => {
    const key = beat + ":" + published;
    const value = cache.get(key) ?? classify(beat, published);
    cache.set(key, value);
    return value;
  };
  return Object.assign((beat: string, published: string): Reaction => {
    const value = inspect(beat, published);
    return typeof value === "string" ? value : "venues" in value ? "paired" : "price_only";
  }, { minuteCoverage, pairing(beat: string, published: string) {
    const value = inspect(beat, published);
    return typeof value === "object" && "venues" in value ? value : undefined;
  }, priceWatch(beat: string, published: string) {
    const value = inspect(beat, published);
    return typeof value === "object" && !("venues" in value) && "minute_prices" in value ? value : undefined;
  }, sampleWatch(beat: string, published: string) {
    const value = inspect(beat, published);
    return typeof value === "object" && "observations" in value ? value : undefined;
  } });
}
