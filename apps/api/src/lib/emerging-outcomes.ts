import type { Sql } from "@rarebird/db";
import type { AttentionCandidate } from "@rarebird/contracts";
import { MARKET_PROFILES, benchmarkFor } from "./quant-market.js";

type Point = { instrument: string; at: string; known_at: string; close: number };
export type EmergingReference = { kind: "stock" | "crypto"; feed: string; instrument: string; benchmark: Array<{ instrument: string; weight: number }>;
  interval_ms: number; assessed_at: string; market_at: string; points: Point[]; scope: string };
export type EmergingOutcome = { minutes: number; due_at: string; status: "pending" | "observed" | "missing"; observed_at: string | null;
  market_at: string | null; asset_return: number | null; benchmark_return: number | null; excess_return: number | null; reason: string | null };
const iso = (n: number) => new Date(n).toISOString();
const stamp = (v: unknown) => v instanceof Date ? v.toISOString() : String(v);
const decode = (v: unknown): any => typeof v === "string" ? JSON.parse(v) : v;
/** References are actual closed bars, never rolling-return inversion or tokenized shares. */
export function outcomeProfile(candidate: AttentionCandidate, now: number): Omit<EmergingReference, "market_at" | "points"> | null {
  const m = candidate.market;
  if (!m || Date.parse(m.observed_at) > now || Date.parse(m.known_at) > now || Date.parse(m.expires_at) <= now) return null;
  if (candidate.asset === "equity" && /^Alpaca (iex|sip)$/.test(m.source) && m.baseline_status === "ready") {
    return { kind: "stock", feed: m.source.split(" ")[1]!, instrument: candidate.ticker, benchmark: [{ instrument: "SPY", weight: 1 }],
      interval_ms: 60_000, assessed_at: iso(now), scope: `${m.source}; actual listed shares versus SPY, observed one-minute closes before fees, not filled trades.` };
  }
  const p = MARKET_PROFILES.find(p => p.beat_id === candidate.beat_id && p.kind === "crypto");
  if (candidate.asset !== "crypto" || !p || !/kraken/i.test(m.source)) return null;
  return { kind: "crypto", feed: "kraken", instrument: p.id, benchmark: benchmarkFor(p).components.map(p => ({ instrument: p.instrument_id, weight: p.weight })),
    interval_ms: 300_000, assessed_at: iso(now), scope: "Verified Kraken crypto profile and same-venue peer proxy; five-minute closes, not consolidated crypto prices or executable P&L." };
}
async function points(sql: Sql, profile: Omit<EmergingReference, "market_at" | "points">, start: number, end: number, knownBy: number, proofClock = knownBy): Promise<Point[]> {
  const ids = [profile.instrument, ...profile.benchmark.map(b => b.instrument)];
  if (profile.kind === "stock") {
    const rows = await sql.unsafe<Array<{ symbol: string; started_at: unknown; observed_at: unknown; bar: unknown }>>(`select symbol,started_at,observed_at,bar from public.rarebird_stock_bars
      where feed=$1 and symbol=any($2::text[]) and started_at>=to_timestamp($3) and started_at<=to_timestamp($4)
      and observed_at<=to_timestamp($5) order by started_at,symbol limit 32`, [profile.feed, ids, start / 1000, end / 1000, knownBy / 1000]);
    return rows.flatMap(r => {
      const b = decode(r.bar), at = Date.parse(stamp(r.started_at)) + 60_000;
      return Number.isFinite(b.close) && b.close > 0 && b.volume > 0 && at <= knownBy && Date.parse(stamp(r.observed_at)) <= knownBy ? [{ instrument: r.symbol, at: iso(at), known_at: stamp(r.observed_at), close: b.close }] : [];
    });
  }
  const sources = await sql.unsafe<Array<{ instrument_id: string; snapshot: unknown }>>(`select instrument_id,snapshot from public.newsbeat_market_sources where instrument_id=any($1::text[])`, [ids]);
  const verified = new Set(sources.filter(r => { const s = decode(r.snapshot); return s?.instrument?.id === r.instrument_id && s.instrument.kind === "crypto" &&
    s.instrument.status === "online" && Date.parse(s.instrument.verified_at) <= proofClock; }).map(r => r.instrument_id));
  if (ids.some(id => !verified.has(id))) return [];
  const rows = await sql.unsafe<Array<{ instrument_id: string; started_at: unknown; observed_at: unknown; close_price: number; trades: number }>>(`select instrument_id,started_at,observed_at,close_price,trades from public.newsbeat_market_bars
    where instrument_id=any($1::text[]) and started_at>=to_timestamp($2) and started_at<=to_timestamp($3)
    and observed_at<=to_timestamp($4) order by started_at,instrument_id limit 32`, [ids, start / 1000, end / 1000, knownBy / 1000]);
  return rows.flatMap(r => { const at = Date.parse(stamp(r.started_at)) + 300_000;
    return Number.isFinite(r.close_price) && r.close_price > 0 && r.trades > 0 && at <= knownBy && Date.parse(stamp(r.observed_at)) <= knownBy ? [{ instrument: r.instrument_id, at: iso(at), known_at: stamp(r.observed_at), close: r.close_price }] : []; });
}
export function alignedPoints(rows: Point[], profile: Pick<EmergingReference, "instrument" | "benchmark">, earliest: number, latest: number, first = false): Point[] | null {
  const required = [profile.instrument, ...profile.benchmark.map(b => b.instrument)];
  const times = [...new Set(rows.map(r => r.at))].filter(t => Date.parse(t) >= earliest && Date.parse(t) <= latest).sort();
  if (!first) times.reverse();
  for (const at of times) {
    const matched = required.map(id => rows.find(r => r.instrument === id && r.at === at));
    if (matched.every((p): p is Point => !!p && p.close > 0 && Number.isFinite(p.close))) return matched;
  }
  return null;
}
export async function freezeEmergingReference(sql: Sql, candidate: AttentionCandidate, now: number): Promise<EmergingReference | null> {
  const profile = outcomeProfile(candidate, now); if (!profile) return null;
  try {
    const data = await points(sql, profile, now - 2 * profile.interval_ms, now, now);
    const match = alignedPoints(data, profile, now - profile.interval_ms, now);
    return match ? { ...profile, market_at: match[0]!.at, points: match } : null;
  } catch { return null; }
}
export function initialEmergingOutcomes(now: number, reference: EmergingReference | null): EmergingOutcome[] {
  return [15, 60, 240].map(minutes => ({ minutes, due_at: iso(now + minutes * 60_000), status: reference ? "pending" : "missing", observed_at: reference ? null : iso(now),
    market_at: null, asset_return: null, benchmark_return: null, excess_return: null, reason: reference ? null : "No fresh verified aligned asset and benchmark reference was available at first assessment; never reconstructed later." }));
}
export async function settleEmergingOutcomes(sql: Sql, reference: EmergingReference | null, outcomes: EmergingOutcome[], now: number): Promise<EmergingOutcome[]> {
  if (!reference) return outcomes;
  const settled: EmergingOutcome[] = [];
  for (const o of outcomes) {
    if (o.status !== "pending" || Date.parse(o.due_at) > now) { settled.push(o); continue; }
    const due = Date.parse(o.due_at), grace = 10 * 60_000;
    let matched: Point[] | null = null;
    // Price evidence must have been retained by the grace deadline even on a late worker tick.
    // Current instrument-ID verification has its own proof clock; refreshed metadata is not a new price.
    const priceCutoff = Math.min(now, due + grace);
    try { matched = alignedPoints(await points(sql, reference, due - reference.interval_ms, priceCutoff, priceCutoff, now), reference, due, priceCutoff, true); } catch { /* Source holds remain missing, not zero. */ }
    if (!matched) {
      settled.push(now >= due + grace ? { ...o, status: "missing", observed_at: iso(now), reason: "No aligned traded asset/benchmark bars were retained within ten minutes of the outcome due time." } : o);
      continue;
    }
    const price = (id: string, rows: Point[]) => rows.find(p => p.instrument === id)!.close;
    const asset = price(reference.instrument, matched) / price(reference.instrument, reference.points) - 1;
    const benchmark = reference.benchmark.reduce((sum, b) => sum + b.weight * (price(b.instrument, matched!) / price(b.instrument, reference.points) - 1), 0);
    settled.push({ ...o, status: "observed", observed_at: iso(now), market_at: matched[0]!.at, asset_return: asset, benchmark_return: benchmark, excess_return: asset - benchmark, reason: null });
  }
  return settled;
}
