"use client";
import { useEffect, useState } from "react";
import type { SnapshotStatus } from "@rarebird/api";
import { startVisiblePolling } from "@/lib/visible-polling";
import { API_BASE } from "./content";
import { CardTray, FeatureCard, InsetPanel } from "./public-page";

export default function StatusBoard() {
  const [data, setData] = useState<SnapshotStatus | null>(null);
  const [failed, setFailed] = useState(false);
  useEffect(() => startVisiblePolling(async signal => {
    try {
      const response = await fetch(`${API_BASE}/status`, { signal, credentials: "omit", cache: "no-store" });
      if (!response.ok) throw new Error("unavailable");
      const value: SnapshotStatus = await response.json();
      if (!["ready", "partial", "unavailable"].includes(value.status) || !Array.isArray(value.notes)) throw new Error("invalid_status");
      setData(value); setFailed(false);
    } catch { if (!signal.aborted) { setFailed(true); setData(null); } }
  }, { intervalMs: 600_000 }), []);
  const stamp = data?.last_refresh_at ? new Date(data.last_refresh_at).toLocaleString(undefined, { timeZoneName: "short" }) : "No published batch";
  return <div className="status-current" aria-live="polite">
    <InsetPanel>
      <p className="status-current-label">{failed ? "Status unavailable" : !data ? "Reading saved status…" : data.status === "ready" ? "Snapshot ready" : data.status === "partial" ? "Snapshot available · Partial coverage" : "No timely batch available"}</p>
      <p>Last published: <time dateTime={data?.last_refresh_at ?? undefined}>{stamp}</time></p>
      <p>Collection runs every ten minutes. This page observes saved evidence; it does not probe providers or run a model.</p>
    </InsetPanel>
    {data && <>
      <CardTray columns={3}>
        <FeatureCard eyebrow="Saved market measurements" title={`${data.stock_prices} stocks · ${data.crypto_prices} crypto`} description="Latest saved provider measurements. Original observation times determine freshness; these counts do not guarantee current prices." />
        <FeatureCard eyebrow="Twelve-hour evidence window" title={`${data.useful_reports} useful reports`} description={`${data.reports} collected reports remain in the window. Only accepted identity, relevance and materiality judgments enter the agent feed.`} />
        <FeatureCard eyebrow="Combined market + reporting" title={`${data.active_assessments} active assessments`} description={`Scoring: ${data.scoring}. An empty result or partial coverage does not prove that nothing happened.`} />
      </CardTray>
      {data.notes.length > 0 && <InsetPanel><h2>Coverage notes</h2><ul>{data.notes.map((note, i) => <li key={`${i}:${note}`}>{note}</li>)}</ul></InsetPanel>}
    </>}
  </div>;
}
