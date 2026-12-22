import { PolymarketPairsSchema, prunePolymarketPairs } from "./polymarket-pairs.js";
import { z } from "zod";
import { randomUUID } from "node:crypto";
import { AttentionAssessmentSchema, EarlyPairingSchema, PriceWatchSchema, SampleWatchSchema } from "@rarebird/contracts";
import type { TypeSafeTypedInput, TypeSafeTypedResult } from "./typesafe.js";
import { HyperliquidMemorySchema, pruneHyperliquid } from "./hyperliquid.js";
import { KalshiSnapshotSchema, pruneKalshi } from "./kalshi.js";

export const RETENTION_MS = 12 * 3600_000;
export const REFRESH_MS = 10 * 60_000;
export const MAX_SNAPSHOT_BYTES = 2_000_000;
export const iso = (at: number) => new Date(at).toISOString();
const at = z.string().datetime();
const score = z.number().finite().min(0).max(1);
export const JudgmentSchema = z.object({ identity: score, relevance: score, novelty: score, materiality: score,
  favorable: score, adverse: score, model: z.string(), request_hash: z.string(), scored_at: at, sequence: z.number().int().nonnegative() });
export type Judgment = z.infer<typeof JudgmentSchema>;
export const ReportSchema = z.object({ id: z.string(), title: z.string().max(500), url: z.string().url().max(1000), source: z.string().max(120),
  social: z.literal("x").optional(),
  pairings: z.record(EarlyPairingSchema).optional(),
  price_watches: z.record(PriceWatchSchema).optional(),
  sample_watches: z.record(SampleWatchSchema).optional(),
  // Only the affected identities travel with unresolved headlines. Public
  // reads must never load cost receipts or expose reservation identifiers.
  reserved_assets: z.array(z.string()).max(4).optional(),
  published_at: at, first_seen_at: at, candidates: z.array(z.string()).max(4), moved_assets: z.array(z.string()).max(4).optional(), scores: z.record(JudgmentSchema) });
export type Report = z.infer<typeof ReportSchema>;
export const QuoteSchema = z.object({ beat_id: z.string(), symbol: z.string(), price: z.number().finite().positive(), observed_at: at, collected_at: at,
  provider: z.enum(["alpaca", "coingecko"]), source_url: z.string().url(), kind: z.enum(["trade", "minute_close", "daily_close", "reference_price", "midpoint"]),
  feed: z.string(), change_percent: z.number().finite().nullable(), change_horizon: z.enum(["prior_close", "24h"]),
  bid: z.number().positive().nullable(), ask: z.number().positive().nullable(),
  change_1h_percent: z.number().finite().nullable(), market_cap: z.number().finite().nonnegative().nullable(), volume_24h: z.number().finite().nonnegative().nullable(),
  provider_id: z.string().nullable() });
export type Quote = z.infer<typeof QuoteSchema>;
export type Trace = { input: TypeSafeTypedInput; output: TypeSafeTypedResult; at: string };
export const MemorySchema = z.object({ version: z.literal(1), epoch: z.string(), sequence: z.number().int().nonnegative(), generated_at: at.nullable(),
  reports: z.array(ReportSchema).max(500), quotes: z.record(QuoteSchema),
  samples: z.record(z.array(z.tuple([z.number(), z.number().positive()])).max(8)),
  assessments: z.array(AttentionAssessmentSchema).max(64),
  comparisons: z.array(z.object({ left: z.string(), right: z.string(), same_event: score, duplicate: score, model: z.string(), request_hash: z.string(), scored_at: at })).max(160),
  traces: z.array(z.object({ input: z.custom<TypeSafeTypedInput>(v => !!v && typeof v === "object"), output: z.custom<TypeSafeTypedResult>(v => !!v && typeof v === "object"), at })).max(8),
  hyperliquid: HyperliquidMemorySchema.optional(),
  polymarket: PolymarketPairsSchema.optional(),
  kalshi: KalshiSnapshotSchema.optional(),
  coverage: z.object({ stock_quotes: z.number().int(), crypto_quotes: z.number().int(), news_sources: z.number().int().nonnegative(),
    news_requests: z.number().int().nonnegative().optional(), reports_truncated: z.boolean().optional(),
    evaluation_failed: z.boolean().optional(),
    notes: z.array(z.string()).max(20), scoring: z.enum(["ready", "partial", "disabled", "unavailable"]) }) });
export type Memory = Omit<z.infer<typeof MemorySchema>, "traces"> & { traces: Trace[] };
export function newsWorkerStatus(memory: Memory, now: number) {
  if (!memory.generated_at) return "unavailable";
  const age = now - Date.parse(memory.generated_at);
  return age >= 0 && age < REFRESH_MS + 120_000 ? memory.coverage.scoring : "stale";
}

// Only new snapshots distinguish a failed batch from work on another asset.
// Older partial snapshots cannot safely be promoted to ready.
export function newsMatchingStatus(memory: Memory, now: number, pending: number) {
  const worker = newsWorkerStatus(memory, now);
  if (worker !== "ready" && worker !== "partial") return worker;
  if (pending || worker === "partial" && memory.coverage.evaluation_failed === undefined) return "partial";
  return "ready";
}

// Missing source counts, incomplete checks and storage limits affect every scope.
export function newsBatchReady(memory: Memory, now: number, scopedPending?: number) {
  const status = scopedPending === undefined ? newsWorkerStatus(memory, now) : newsMatchingStatus(memory, now, scopedPending);
  return status === "ready" && !memory.coverage.evaluation_failed && memory.coverage.news_sources > 0 &&
    memory.coverage.news_sources === memory.coverage.news_requests && !memory.coverage.reports_truncated;
}
export const emptyMemory = (): Memory => ({ version: 1, epoch: randomUUID(), sequence: 0, generated_at: null, reports: [], quotes: {}, samples: {}, assessments: [], comparisons: [], traces: [],
  coverage: { stock_quotes: 0, crypto_quotes: 0, news_sources: 0, notes: ["No batch has been published."], scoring: "unavailable" } });
const current = (value: string, now: number) => Number.isFinite(Date.parse(value)) && Date.parse(value) <= now && Date.parse(value) > now - RETENTION_MS;
/** Enforced on every read, not only on a successful scheduled run. */
export function pruneMemory(input: Memory, now: number): Memory {
  const reports = input.reports.filter(r => current(r.published_at, now) && current(r.first_seen_at, now));
  const ids = new Set(reports.map(r => r.id));
  const quotes = Object.fromEntries(Object.entries(input.quotes).filter(([, q]) => current(q.collected_at, now)));
  const hyperliquid = pruneHyperliquid(input.hyperliquid, now);
  const polymarket = prunePolymarketPairs(input.polymarket, now);
  const kalshi = pruneKalshi(input.kalshi, now);
  const base = { ...input }; delete base.hyperliquid; delete base.polymarket; delete base.kalshi;
  return { ...base, reports, quotes, ...(hyperliquid ? { hyperliquid } : {}), ...(polymarket ? { polymarket } : {}), ...(kalshi ? { kalshi } : {}),
    samples: Object.fromEntries(Object.entries(input.samples).filter(([id]) => id in quotes).map(([id, rows]) => [id, rows.filter(([at]) => at <= now && at > now - 70 * 60_000).slice(-8)])),
    // Keep an expired assessment as context only; public attention filters its expiry separately.
    assessments: input.assessments.filter(a => current(a.evaluated_at, now) && a.news.every(n => ids.has(n.report_id))),
    comparisons: input.comparisons.filter(p => ids.has(p.left) && ids.has(p.right) && current(p.scored_at, now)),
    traces: input.traces.filter(t => current(t.at, now) && !reportsExpiredInTrace(t.input, now)).slice(-8) };
}
function reportsExpiredInTrace(input: TypeSafeTypedInput, now: number): boolean {
  // Original state is retained only while every dated source in it is inside the rolling window.
  const walk = (value: unknown): boolean => value !== null && typeof value === "object" && Object.entries(value).some(([key, item]) =>
    key === "published_at" && typeof item === "string" ? !current(item, now) : walk(item));
  return walk(input.state);
}
export const useful = (j: Judgment | undefined): j is Judgment => !!j && j.identity >= .90 && j.relevance >= .65 && j.materiality >= .40;

/** Oldest retained payloads yield to current evidence, rather than letting an oversized batch break publication. */
export function fitMemory(input: Memory, now: number): Memory {
  let memory = pruneMemory(structuredClone(input), now), dropped = 0;
  while (Buffer.byteLength(JSON.stringify(memory)) > MAX_SNAPSHOT_BYTES) {
    if (memory.kalshi) delete memory.kalshi;
    else if (memory.traces.length) memory.traces.shift();
    else if (memory.hyperliquid?.minute_closes) delete memory.hyperliquid.minute_closes;
    else if (memory.polymarket) {
      delete memory.polymarket;
      memory.coverage.notes = [...memory.coverage.notes.filter(n => !n.startsWith("Polymarket ·")).slice(0, 19),
        "Polymarket samples omitted to keep the snapshot below 2 MB."];
    }
    else if (memory.hyperliquid) { delete memory.hyperliquid; memory.coverage.notes = [...memory.coverage.notes.slice(0, 19), "Hyperliquid additions were omitted to protect existing coverage inside the 2 MB snapshot limit."]; }
    else if (memory.reports.length) { memory.reports.pop(); dropped++; memory = pruneMemory(memory, now); }
    else if (Object.values(memory.samples).some(rows => rows.length > 2)) memory.samples = Object.fromEntries(Object.entries(memory.samples).map(([id, rows]) => [id, rows.slice(-2)]));
    else throw new Error("snapshot_too_large");
  }
  if (dropped) memory.coverage.reports_truncated = true;
  if (dropped) memory.coverage.notes = [...memory.coverage.notes.slice(0, 19), `${dropped} older reports omitted to keep the current snapshot below 2 MB.`];
  // Reserve room for the disclosure added above.
  if (Buffer.byteLength(JSON.stringify(memory)) > MAX_SNAPSHOT_BYTES) { memory.reports.pop(); memory = pruneMemory(memory, now); }
  return memory;
}
