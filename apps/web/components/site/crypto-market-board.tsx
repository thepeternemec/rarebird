"use client";

import { useEffect, useState } from "react";
import type { CryptoMarketRow, CryptoMarketsPayload, Sourced } from "@rarebird/contracts";
import { API_BASE } from "./content";
import { publicSnapshotUrl } from "@/lib/public-snapshot-url";
import { startVisiblePolling } from "@/lib/visible-polling";

type Markets = Sourced<CryptoMarketsPayload>;
type MarketState = { snapshot: Markets | null; loading: boolean; failed: boolean; now: number };
const refreshMs = 600_000;
const freshnessMs = 12 * 60_000;

export function useCryptoMarkets(enabled: boolean) {
  const [revision, setRevision] = useState(0);
  const [state, setState] = useState<MarketState>({ snapshot: null, loading: true, failed: false, now: 0 });
  useEffect(() => {
    if (!enabled) return;
    let stopped = false;
    const stop = startVisiblePolling(async (signal, initial) => {
      setState(previous => ({ ...previous, loading: true, now: Date.now() }));
      try {
        const response = await fetch(publicSnapshotUrl(API_BASE, "/v2/markets", initial && revision > 0), { signal, credentials: "omit" });
        if (!response.ok) throw new Error("Crypto prices unavailable");
        const snapshot: Markets = await response.json();
        if (!Array.isArray(snapshot.data?.assets)) throw new Error("Invalid market snapshot");
        if (!stopped) setState({ snapshot, loading: false, failed: false, now: Date.now() });
        // Follow the original basket expiry, including a nearly-expired CDN hit.
        return Date.parse(snapshot.fetched_at) + snapshot.ttl_seconds * 1000;
      } catch {
        if (!stopped) setState(previous => ({ ...previous, loading: false, failed: true, now: Date.now() }));
      }
    }, { intervalMs: refreshMs, timeoutMs: 20_000, intervalFromCompletion: true });
    const clock = window.setInterval(() => setState(previous => ({ ...previous, now: Date.now() })), 5000);
    return () => { stopped = true; stop(); window.clearInterval(clock); };
  }, [enabled, revision]);
  return { ...state, refresh: () => setRevision(previous => previous + 1) };
}

export function cryptoQuoteState(coin: CryptoMarketRow | undefined, snapshot: Markets | null | undefined, now: number, failed = false): "unavailable" | "stale" | "fresh" {
  const age = now - Date.parse(coin?.observed_at ?? "");
  if (!coin || coin.price_usd === null || !Number.isFinite(coin.price_usd) || !Number.isFinite(age) || age < -60_000) return "unavailable";
  if (!snapshot) return "stale";
  const fetchedAge = now - Date.parse(coin.fetched_at ?? snapshot.fetched_at);
  return failed || snapshot.freshness.status !== "fresh" || age > freshnessMs || !Number.isFinite(fetchedAge)
    || fetchedAge < -60_000 || fetchedAge > snapshot.ttl_seconds * 1000 ? "stale" : "fresh";
}

export function cryptoCoverageLabel(snapshot: Markets): string {
  const coverage = snapshot.data.catalog_coverage;
  if (coverage) return `${coverage.quoted} of ${coverage.total} catalog assets priced · ${coverage.mapped} mapped · ${coverage.returned} returned · ${coverage.unmapped.length} unmapped · ${coverage.missing.length} missing · ${coverage.unavailable.length} unavailable`;
  return snapshot.data.coverage === "market_cap_ranked" ? `${snapshot.data.assets.length} coins in the market-cap rankings` : `Rankings unavailable · ${snapshot.data.assets.length} tracked coins`;
}
