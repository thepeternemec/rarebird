import type { EarlyPairing } from "@rarebird/contracts";
import { HYPERLIQUID_OBSERVATION_MS, hyperliquidWorkspaceSnapshot, privatePairMarks } from "./hyperliquid.js";
import type { Memory } from "./memory.js";

export type Reaction = "paired" | "price_only" | "unknown" | "moved";
export type NewsWindow = {
  (beat: string, published: string): Reaction;
  pairing(beat: string, published: string): EarlyPairing | undefined;
};
type Sample = { at: number; value: number };
const minute = 60_000;
const maxGap = HYPERLIQUID_OBSERVATION_MS;

// Bound the interval with the last point at or before publication and a fresh
// later point. A post-only series can reveal a move but cannot establish calm.
// Check every saved observation, including a spike that subsequently reversed.
function change(points: Sample[], published: number, now: number, odds = false) {
  const relevant = points.filter(p => p.at >= published - maxGap && p.at <= now && p.value > 0 && Number.isFinite(p.value));
  const anchor = relevant.filter(p => p.at <= published).at(-1) ?? relevant[0];
  const last = relevant.at(-1);
  if (!anchor || !last || last.at <= published || last.at - anchor.at < minute) return "unknown";
  let min = anchor.value, max = anchor.value, previous = anchor.at;
  let complete = anchor.at <= published && last.at - published >= minute && now - last.at < maxGap;
  for (const point of relevant) {
    if (point.at <= anchor.at) continue;
    if (point.at - previous > maxGap) complete = false;
    previous = point.at;
    min = Math.min(min, point.value);
    max = Math.max(max, point.value);
    const excursion = odds ? max - min : (max - min) / anchor.value * 100;
    if (excursion >= (odds ? 2 : .5) - 1e-8) return "moved";
  }
  return complete ? "quiet" : "unknown";
}

// All the observations in the window need a contemporaneous price from one
// source. Never pair two timestamps on opposite sides of the headline.
function alignedPrices(odds: Sample[], prices: Sample[], published?: number) {
  const aligned: Sample[] = [];
  for (const quote of odds) {
    const price = prices.find(p => Math.abs(p.at - quote.at) <= minute &&
      (published === undefined || (p.at <= published) === (quote.at <= published)));
    if (!price || price.at <= (aligned.at(-1)?.at ?? 0)) return [];
    aligned.push(price);
  }
  return aligned;
}

function synchronized(odds: Sample[], prices: Sample[], published: number, now: number) {
  const start = odds.filter(p => p.at <= published).length - 1;
  if (start < 0) return;
  const aligned = alignedPrices(odds.slice(start), prices, published);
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
      return consecutive(odds) && [perps.get(t.beat_id) ?? [], references(t.beat_id)]
        .some(prices => consecutive(alignedPrices(odds, prices)));
    });
    const describe = (rows: typeof poly) => [...new Set(rows.map(t => t.ticker))].join(", ") || "none";
    onCoverage(`Polymarket · Fresh books ${describe(fresh)} · Two price-aligned samples ${describe(paired)}.`);
  }
  const classify = (beat: string, timestamp: string): Exclude<Reaction, "paired"> | EarlyPairing => {
    const published = Date.parse(timestamp);
    if (!Number.isFinite(published) || published >= now) return "unknown";
    const prices = references(beat);
    const reference = change(prices, published, now);
    const perp = change(perps.get(beat) ?? [], published, now);
    if (reference === "moved" || perp === "moved") return "moved";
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
        ?? (reference === "quiet" ? synchronized(t.samples, prices, published, now) : undefined);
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
    if (venues.size && until > now) return {
      venues: [...venues], observed_at: new Date(observed).toISOString(), valid_until: new Date(until).toISOString(),
    };
    return reference === "quiet" || perp === "quiet" ? "price_only" : "unknown";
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
    return typeof value === "string" ? value : "paired";
  }, { pairing(beat: string, published: string) {
    const value = inspect(beat, published);
    return typeof value === "string" ? undefined : value;
  } });
}
