"use client";

import { useEffect, useState } from "react";
import { AttentionAssessmentFeedResponseSchema, type AttentionAssessmentFeedResponse } from "@rarebird/contracts/attention-assessment";
import { publicSnapshotUrl } from "@/lib/public-snapshot-url";
import type { venueSnapshot } from "./home-polymarket-feed";

/** A single pair of anonymous snapshot reads per page, also shared by the landing tabs. */
export function useOpeningSnapshot(revision: number) {
  const [sources, setSources] = useState<{ attention: AttentionAssessmentFeedResponse | null; markets: Parameters<typeof venueSnapshot>[0] } | null>(null);
  const [loading, setLoading] = useState(true), [failed, setFailed] = useState(false), [now, setNow] = useState(0);
  useEffect(() => {
    const controller = new AbortController();
    let alive = true;
    setLoading(true); setFailed(false);
    const get = (url: string) => fetch(url, { signal: controller.signal, credentials: "omit", headers: { Accept: "application/json" } });
    void Promise.allSettled([
      get("/api/markets?include=hyperliquid").then(async response => { if (!response.ok) throw new Error("markets"); return response.json(); }),
      get(publicSnapshotUrl("/api", "/v2/attention?limit=50")).then(async response => { if (!response.ok) throw new Error("attention"); return response.json(); }),
    ]).then(([marketResult, attentionResult]) => {
      if (!alive) return;
      let attention: AttentionAssessmentFeedResponse | null = null;
      if (attentionResult.status === "fulfilled") {
        const parsed = AttentionAssessmentFeedResponseSchema.safeParse(attentionResult.value);
        if (parsed.success) attention = parsed.data;
      }
      const markets = marketResult.status === "fulfilled" ? marketResult.value : null;
      setSources({ attention, markets }); setNow(Date.now()); setLoading(false);
      setFailed(!attention && !markets);
    }).catch(() => { if (alive) { setLoading(false); setFailed(true); } });
    return () => { alive = false; controller.abort(); };
  }, [revision]);
  return { sources, loading, failed, now, setNow };
}
