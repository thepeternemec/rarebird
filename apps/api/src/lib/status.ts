import { newsBatchReady, pruneMemory, useful, REFRESH_MS, iso, type Memory } from "./memory.js";

/** Observes the same saved snapshot as every reader. No probes, history, writes or inference. */
export function snapshotStatus(saved: Memory, now: number) {
  const memory = pruneMemory(saved, now);
  const age = memory.generated_at ? now - Date.parse(memory.generated_at) : null;
  const fresh = age !== null && age >= 0 && age <= REFRESH_MS + 120_000;
  const stock = Object.values(memory.quotes).filter(q => q.provider === "alpaca").length;
  const crypto = Object.values(memory.quotes).filter(q => q.provider === "coingecko").length;
  return {
    status: !fresh ? "unavailable" as const : newsBatchReady(memory, now) && stock > 0 && crypto > 0 ? "ready" as const : "partial" as const,
    checked_at: iso(now), last_refresh_at: memory.generated_at, refresh_interval_seconds: REFRESH_MS / 1000, memory_hours: 12,
    batch_fresh: fresh, stock_prices: stock, crypto_prices: crypto,
    reports: memory.reports.length, useful_reports: memory.reports.filter(r => Object.values(r.scores).some(useful)).length,
    active_assessments: memory.assessments.filter(a => Date.parse(a.expires_at) > now).length,
    news_requests: memory.coverage.news_requests, news_succeeded: memory.coverage.news_sources,
    scoring: memory.coverage.scoring, notes: memory.coverage.notes,
  };
}
export type SnapshotStatus = ReturnType<typeof snapshotStatus>;
