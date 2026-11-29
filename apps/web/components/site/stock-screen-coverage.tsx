"use client";

import { memo, useState } from "react";
import Link from "next/link";
import { ArrowUpRight } from "lucide-react";
import { STOCK_SCREENER_UNIVERSE, type ScreenState, type StockScreenerFeed } from "@rarebird/contracts";
import { workspaceAssetHref, workspaceSearchHref } from "@/lib/workspace-links";

const labels: Record<ScreenState, string> = { candidate: "Setup detected", quiet: "No setup", extended: "Already extended", data_hold: "Data hold", warming_up: "Building baseline" };

export default memo(function StockScreenCoverage({ feed, readHold }: { feed: StockScreenerFeed | null; readHold: string | null }) {
  const [search, setSearch] = useState("");
  const universe = feed?.universe ?? STOCK_SCREENER_UNIVERSE;
  const bySymbol = new Map(feed?.coverage.map(row => [row.symbol, row]));
  const counts = !readHold && feed?.coverage_counts;
  return <details className="rb-screen-coverage"><summary>Screen coverage <span>{universe.length} stocks · SPY benchmark</span></summary>
    <p className="rb-screen-small">Constituent snapshot observed {feed?.universe_snapshot?.observed_at.slice(0, 10) ?? "2026-11-26"}. Membership alone does not mean a stock was screened.</p>
    <p className="rb-screen-small">{counts ? `${counts.screened} screened · ${counts.warming_up} warming up · ${counts.held} held. ${counts.with_measurement} with a measured window.` : readHold ?? "Coverage counts are not yet available."}</p>
    <label className="rb-screen-search">Find a constituent<input type="search" value={search} onChange={event => setSearch(event.target.value)} placeholder="Ticker or company" /></label>
    <section className="rb-screen-universe" aria-label="Stock coverage">
      {universe.filter(stock => `${stock.symbol} ${stock.label}`.toLowerCase().includes(search.trim().toLowerCase())).map(stock => {
        const row = readHold ? undefined : bySymbol.get(stock.symbol);
        const baseline = row?.baseline, metrics = feed?.source.last_scan_at && row?.metrics;
        return <div key={stock.symbol}>
          <div className="rb-screen-stock-name"><Link href={stock.beat_id ? workspaceAssetHref(stock.beat_id) : workspaceSearchHref(stock.symbol)}>{stock.symbol}<ArrowUpRight size={13} /></Link><span>{stock.label}</span></div>
          <div className="rb-screen-stock-reading"><strong>{metrics ? `${metrics.relative_return_bps >= 0 ? "+" : ""}${(metrics.relative_return_bps / 100).toFixed(2)}%` : "—"}</strong>
            <span>{metrics ? <>5m vs. SPY, window ended <time dateTime={metrics.measured_at}>{new Date(metrics.measured_at).toLocaleTimeString()}</time></> : "No current measurement"}</span></div>
          <span className="rb-screen-stock-state">{row ? labels[row.state] : "Coverage unavailable"}</span>
          <p className="rb-screen-small">{row?.reason ?? readHold ?? "Waiting for a recorded check."}</p>
          {baseline && <p className="rb-screen-small">{baseline.contiguous_minutes} / {baseline.required_minutes} consecutive minutes{baseline.missing_between_minutes > 0 && <> · {baseline.aligned_minutes} aligned · {baseline.missing_between_minutes} missing between observations</>}</p>}
        </div>;
      })}
    </section>
  </details>;
});
