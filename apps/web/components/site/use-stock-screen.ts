"use client";

import { useCallback, useEffect, useState } from "react";
import type { StockScreenerFeed } from "@rarebird/contracts";
import { API_BASE } from "./content";

/** One shared, visibility-aware read for the whole stock workspace. Never starts a worker. */
export function useStockScreen(enabled = true) {
  const [feed, setFeed] = useState<StockScreenerFeed | null>(null);
  const [error, setError] = useState(false), [loading, setLoading] = useState(true), [now, setNow] = useState(0);
  const [revision, setRevision] = useState(0);
  const refresh = useCallback(() => setRevision(value => value + 1), []);
  useEffect(() => {
    if (!enabled) return;
    let current: AbortController | undefined;
    let alive = true;
    async function read() {
      if (document.hidden || current) return;
      const request = new AbortController();
      current = request;
      const timeout = window.setTimeout(() => request.abort(), 12000);
      try {
        const response = await fetch(API_BASE + "/v2/stock-screener", { cache: "no-store", signal: request.signal });
        if (!response.ok) throw new Error("unavailable");
        const next = await response.json() as StockScreenerFeed;
        if (!Array.isArray(next.coverage) || !Array.isArray(next.recent)) throw new Error("invalid snapshot");
        if (alive) { setFeed(next); setError(false); }
      } catch { if (alive) setError(true); }
      finally { window.clearTimeout(timeout); if (alive) setLoading(false); current = undefined; }
    }
    setNow(Date.now()); void read();
    const tick = window.setInterval(() => setNow(Date.now()), 1000);
    const poll = window.setInterval(read, 15000);
    document.addEventListener("visibilitychange", read);
    return () => { alive = false; current?.abort(); clearInterval(tick); clearInterval(poll); document.removeEventListener("visibilitychange", read); };
  }, [enabled, revision]);
  const stale = Boolean(feed?.source.last_scan_at && now - Date.parse(feed.source.last_scan_at) > 90000);
  return { feed, error, loading, now, stale, refresh };
}
export type StockScreenSnapshot = ReturnType<typeof useStockScreen>;
