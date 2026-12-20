"use client";

import { useEffect, useState } from "react";
import { AttentionAssessmentFeedResponseSchema, type AttentionAssessmentFeedResponse } from "@rarebird/contracts/attention-assessment";
import { publicSnapshotUrl } from "@/lib/public-snapshot-url";
import { startVisiblePolling } from "@/lib/visible-polling";
import { API_BASE } from "./content";

/** One deadline-aware reader for both attention surfaces; rendering never starts inference. */
export function useAttentionFeed(asset?: "equity" | "crypto", revision = 0, clockMode: "second" | "expiry" = "second") {
  const [data, setData] = useState<AttentionAssessmentFeedResponse | null>(null);
  const [failed, setFailed] = useState(false), [loading, setLoading] = useState(true), [now, setNow] = useState(0);
  useEffect(() => {
    let alive = true;
    setData(null); setFailed(false); setLoading(true);
    const stop = startVisiblePolling(async (signal, initial) => {
      setLoading(true);
      try {
        const path = asset ? `/v2/attention?asset=${asset}&limit=10` : "/v2/attention?limit=3";
        const response = await fetch(publicSnapshotUrl(API_BASE, path, initial && revision > 0), { credentials: "omit", signal });
        if (!response.ok) throw new Error("attention_unavailable");
        const result = AttentionAssessmentFeedResponseSchema.parse(await response.json());
        if (asset && result.ranking.some(row => row.asset !== asset)) throw new Error("attention_scope_mismatch");
        if (alive) { setData(result); setFailed(false); }
        return Math.min(Date.parse(result.valid_until), ...result.ranking.map(row => Date.parse(row.expires_at)).filter(at => at > Date.now()));
      } catch { if (alive) { setData(null); setFailed(true); } }
      finally { if (alive) { setLoading(false); setNow(Date.now()); } }
    }, { intervalMs: 600_000 });
    setNow(Date.now());
    // This clock only hides expired findings; it does not fetch or infer.
    if (clockMode === "expiry") return () => { alive = false; stop(); };
    const clock = window.setInterval(() => setNow(Date.now()), 1000);
    return () => { alive = false; stop(); clearInterval(clock); };
  }, [asset, revision, clockMode]);
  // The homepage has no countdown. Wake only when a visible value can expire.
  useEffect(() => {
    if (clockMode !== "expiry" || !data) return;
    const deadlines = [data.valid_until, ...(data.movements ?? []).map(row => row.expires_at), ...data.ranking.flatMap(row =>
      row.market ? [row.expires_at, row.market.expires_at] : [row.expires_at]),
      ...(data.news_discoveries ?? []).map(row => row.expires_at),
      ...[...data.ranking, ...(data.news_discoveries ?? [])].flatMap(({development: d}) => d ?
        [d.valid_until, ...[d.pairing, d.price_watch, d.sample_watch].flatMap(w => w ? [w.valid_until] : [])] : [])];
    const next = Math.min(...deadlines.map(value => Date.parse(value)).filter(at => at > now));
    if (!Number.isFinite(next)) return;
    const timer = window.setTimeout(() => setNow(Date.now()), Math.max(0, next - Date.now() + 1));
    return () => window.clearTimeout(timer);
  }, [data, now, clockMode]);
  return { data, failed, loading, now: now || Date.now() };
}
