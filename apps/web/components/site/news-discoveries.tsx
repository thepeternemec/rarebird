"use client";

import type { AttentionAssessmentFeedResponse } from "@rarebird/contracts";
import { assetSharePath, safeEvidenceUrl } from "@/lib/discovery-sharing";
import ShareDiscovery from "./share-discovery";
import "./news-discoveries.css";

export function NewsDiscoveries({ data, now, asset, failed = false, loading = false }: {
  data: AttentionAssessmentFeedResponse | null; now: number; asset: "equity" | "crypto"; failed?: boolean; loading?: boolean;
}) {
  const usable = !failed && data && data.status !== "unavailable" && Date.parse(data.valid_until) > now;
  const rows = usable ? (data.news_discoveries ?? []).filter(n => n.asset === asset && Date.parse(n.expires_at) > now && Date.parse(n.report.published_at) <= now) : [];
  return <section className="nd-panel" aria-label="News discoveries" aria-busy={loading}>
    <header><h2>News discoveries</h2><p>Material reporting selected with TypeSafe AI · Past 24 hours</p></header>
    {rows.length ? <ul className="nd-list">{rows.map(row => <li className="nd-card" key={`${row.beat_id}:${row.report.report_id}`}>
      <a className="nd-asset" href={assetSharePath(row)}>{row.ticker}<span>{row.label}</span></a>
      <p className="nd-headline">{row.report.title}</p>
      <p className="nd-source">{row.report.source} · <time dateTime={row.report.published_at}>{new Date(row.report.published_at).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })}</time></p>
      <details className="nd-evidence"><summary>Evidence</summary>
        <p><a href={safeEvidenceUrl(row.report.url)} target="_blank" rel="noreferrer">Read original report ↗</a></p>
        <p>Original Jev judgments: identity {row.report.identity.toFixed(2)}, relevance {row.report.relevance.toFixed(2)}, novelty {row.report.novelty.toFixed(2)}, materiality {row.report.materiality.toFixed(2)}.</p>
        <p>{row.report.model} · Scored {new Date(row.report.scored_at).toLocaleString()} · Request {row.report.request_hash}</p>
        <p>Headline evidence, not a price forecast. Market response and whether this information is priced in are unknown.</p>
      </details>
      <footer><ShareDiscovery asset={row} compact /><a href={assetSharePath(row)} aria-label={`Open ${row.ticker} price and news`}>Open asset ↗</a></footer>
    </li>)}</ul> : <p className="nd-empty">{loading ? "Loading saved discoveries…" : failed || !usable ? "News discovery is temporarily unavailable." : !data?.news_discoveries ? "The next background scan is preparing news discoveries." : "No qualifying news discoveries in the current saved scan. Search an asset to inspect its reporting."}</p>}
    {usable && data?.coverage.truncated && <p className="nd-coverage">Partial coverage · Selection uses saved, scored reporting; it is not a full-market scan.</p>}
  </section>;
}
