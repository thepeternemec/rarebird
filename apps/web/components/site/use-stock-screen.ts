"use client";

import { useCallback, useEffect, useState } from "react";
import type { StockScreenerFeed } from "@rarebird/contracts";
import { publicSnapshotUrl } from "@/lib/public-snapshot-url";
import { startVisiblePolling } from "@/lib/visible-polling";
import { API_BASE } from "./content";

/** One visibility-aware full snapshot per minute; live quotes keep their independent 15s reader. */
export function useStockScreen(enabled = true) {
  const [feed, setFeed] = useState<StockScreenerFeed | null>(null);
  const [error, setError] = useState(false), [loading, setLoading] = useState(true), [now, setNow] = useState(0);
  const [revision, setRevision] = useState(0);
  const refresh = useCallback(() => setRevision(value => value + 1), []);
  useEffect(() => {
    if (!enabled) return;
    let alive = true;
    const stop = startVisiblePolling(async (signal, initial) => {
      try {
        const response = await fetch(publicSnapshotUrl(API_BASE, "/v2/stock-screener", initial && revision > 0), { credentials: "omit", signal });
        if (!response.ok) throw new Error("unavailable");
        const next = await response.json() as StockScreenerFeed;
        if (!Array.isArray(next.coverage) || !Array.isArray(next.recent) || !Array.isArray(next.active) || !next.source) throw new Error("invalid snapshot");
        if (alive) { setFeed(next); setError(false); }
        // A cached scan can already be partway through its 90s life. Expiry replaces
        // the next minute poll so a healthy producer is not held until a later tick.
        return Math.min(...[Date.parse(next.source.last_scan_at ?? "") + 90000,
          ...next.active.flatMap(alert => [Date.parse(alert.valid_until), Date.parse(alert.expires_at)]),
        ].filter(at => Number.isFinite(at) && at > Date.now()));
      } catch { if (alive) setError(true); }
      finally { if (alive) { setLoading(false); setNow(Date.now()); } }
    }, { intervalMs: 60000, timeoutMs: 12000 });
    setNow(Date.now());
    const tick = window.setInterval(() => setNow(Date.now()), 1000);
    return () => { alive = false; stop(); clearInterval(tick); };
  }, [enabled, revision]);
  const stale = Boolean(feed?.source.last_scan_at && now - Date.parse(feed.source.last_scan_at) > 90000);
  return { feed, error, loading, now, stale, refresh };
}
export type StockScreenSnapshot = ReturnType<typeof useStockScreen>;
