"use client";

import { useEffect, useState } from "react";
import { AttentionAssessmentFeedResponseSchema, type AttentionAssessmentFeedResponse } from "@rarebird/contracts";
import { publicSnapshotUrl } from "@/lib/public-snapshot-url";
import { startVisiblePolling } from "@/lib/visible-polling";
import { API_BASE } from "./content";

/** One deadline-aware reader for both attention surfaces; rendering never starts inference. */
export function useAttentionFeed(asset?: "equity" | "crypto", revision = 0) {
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
    const clock = window.setInterval(() => setNow(Date.now()), 1000);
    return () => { alive = false; stop(); clearInterval(clock); };
  }, [asset, revision]);
  return { data, failed, loading, now: now || Date.now() };
}
