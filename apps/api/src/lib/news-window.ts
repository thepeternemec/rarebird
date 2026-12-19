import { HYPERLIQUID_OBSERVATION_MS, hyperliquidWorkspaceSnapshot } from "./hyperliquid.js";
import type { Memory } from "./memory.js";

export type Reaction = "paired" | "price_only" | "unknown" | "moved";
export type NewsWindow = (beat: string, published: string) => Reaction;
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

/** One read of the already collected market data per worker run. Prices on
 * different venues never form a return. Rolling odds changes cannot substitute
 * for dated observations of the same outcome, strike, side and expiry. */
export function newsWindow(memory: Memory, now: number): NewsWindow {
  const snapshot = hyperliquidWorkspaceSnapshot(memory.hyperliquid, now);
  const perps = new Map(snapshot?.perps.map(p => [p.beat_id, p.mark_history?.map(row =>
    ({ at: Date.parse(row.observed_at), value: row.mark_price })) ?? []]));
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
    return [{ beat: c.beat_id, paired: valid, times: series.filter(q => q.rule_hash === c.rule_hash).map(q => Date.parse(q.observed_at)) }];
  });
  const classify: NewsWindow = (beat, timestamp) => {
    const published = Date.parse(timestamp);
    if (!Number.isFinite(published) || published >= now) return "unknown";
    const reference = change((memory.samples[beat] ?? []).map(([at, value]) => ({ at, value })), published, now);
    const perp = change(perps.get(beat) ?? [], published, now);
    if (reference === "moved" || perp === "moved") return "moved";
    let result: Reaction = reference === "quiet" || perp === "quiet" ? "price_only" : "unknown";
    for (const book of books) {
      if (book.beat !== beat) continue;
      const odds = change(book.paired.map(p => ({ at: Date.parse(p.observed_at), value: p.midpoint_cents })), published, now, true);
      if (odds === "moved") return "moved";
      // A synchronized pair straddling publication is not a before/after pair.
      const aligned = book.paired.filter(p => (Date.parse(p.observed_at) <= published) === (Date.parse(p.mark_observed_at) <= published));
      const mark = change(aligned.map(p => ({ at: Date.parse(p.mark_observed_at), value: p.mark_price })), published, now);
      const start = book.times.filter(t => t <= published).at(-1);
      const complete = start !== undefined && book.times.every(t =>
        t < start || aligned.some(p => Date.parse(p.observed_at) === t));
      if (complete && odds === "quiet" && mark === "quiet") result = "paired";
    }
    return result;
  };
  // The queues and diagnostics reuse the same decision for a given asset and time.
  const cache = new Map<string, Reaction>();
  return (beat, published) => {
    const key = beat + ":" + published;
    const value = cache.get(key) ?? classify(beat, published);
    cache.set(key, value);
    return value;
  };
}
