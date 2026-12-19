"use client";

import { useEffect, useRef } from "react";
import { ArrowUpRight, Clock3 } from "lucide-react";
import type { AttentionNewsDiscovery } from "@rarebird/contracts";
import { assetSharePath, safeEvidenceUrl } from "@/lib/discovery-sharing";
import ShareDiscovery from "./share-discovery";

export const newsDiscoveryKey = (row: AttentionNewsDiscovery) => `${row.beat_id}:${row.report.report_id}`;
const time = (value: string) => new Date(value).toLocaleString([], { month: "short", day: "numeric", hour: "2-digit", minute: "2-digit", timeZoneName: "short" });

/** A saved news judgment stays news; it never becomes a synthetic market assessment. */
export function NewsDiscoveryBlock({ row, now = Date.now(), duplicate = false, onInspect }: {
  row: AttentionNewsDiscovery; now?: number; duplicate?: boolean; onInspect?: (row: AttentionNewsDiscovery) => void;
}) {
  const tabIndex = duplicate ? -1 : undefined, href = assetSharePath(row);
  return <article className="ha-card ha-news" data-news-id={duplicate ? undefined : newsDiscoveryKey(row)} aria-label={`${row.ticker} news discovery`}>
    <header><h3><a className="ha-open" href={href} tabIndex={tabIndex} aria-label={`Open ${row.ticker} ${row.label} price and news`}>{row.ticker}<span>{row.label}</span></a></h3></header>
    <p className="ha-finding">{row.development && Date.parse(row.development.valid_until) > now
      ? row.development.phase === "moving" ? "Move observed" : row.development.phase === "follow_up" ? "Follow-up" : "Developing"
      : "News discovery"} · {row.asset === "crypto" ? "Crypto" : "Stock"}</p>
    <p className="ha-change" title={row.report.title}>{row.report.title}</p>
    <p className="ha-source"><a href={safeEvidenceUrl(row.report.url)} target="_blank" rel="noreferrer" tabIndex={tabIndex} title={`Published ${time(row.report.published_at)}`}>{row.report.source}</a></p>
    <footer><span className="ha-times"><Clock3 size={12} aria-hidden="true" />Expires <time dateTime={row.expires_at}>{time(row.expires_at)}</time></span>
      <span className="ha-actions"><ShareDiscovery asset={row} compact tabIndex={tabIndex} />
        {onInspect && <button type="button" className="ha-details" tabIndex={tabIndex} onClick={() => onInspect(row)}>Evidence</button>}
        <a className="ha-inspect" href={href} tabIndex={tabIndex} aria-label={`Open ${row.ticker} price and news`}>Open <ArrowUpRight size={13} aria-hidden="true" /></a>
      </span>
    </footer>
  </article>;
}

export function NewsDiscoveryDetail({ row, onClose }: { row: AttentionNewsDiscovery; onClose: () => void }) {
  const detail = useRef<HTMLElement>(null);
  useEffect(() => { detail.current?.focus({ preventScroll: true }); detail.current?.scrollIntoView({ block: "nearest" }); }, [row.beat_id, row.report.report_id]);
  return <section ref={detail} tabIndex={-1} className="ms-detail" aria-label="News discovery evidence" onKeyDown={event => {
    if (event.key === "Escape") { event.stopPropagation(); onClose(); }
  }}>
    <header><h3>{row.ticker} · {row.label}</h3><button type="button" onClick={onClose}>Close finding</button></header>
    <ShareDiscovery asset={row} />
    <p className="ms-change">{row.report.title}</p>
    <p><a href={safeEvidenceUrl(row.report.url)} target="_blank" rel="noreferrer">{row.report.source} · Read original report ↗</a></p>
    <p>Published {time(row.report.published_at)} · Collected {row.known_at ? time(row.known_at) : "Unknown"} · Expires {time(row.expires_at)}</p>
    <p>Original Jev judgments: identity {row.report.identity}, relevance {row.report.relevance}, novelty {row.report.novelty}, materiality {row.report.materiality}.</p>
    <p>{row.report.model} · Scored {time(row.report.scored_at)} · Request {row.report.request_hash}</p>
    <p>Headline evidence, not a price forecast. Market response and whether this information is priced in are unknown.</p>
  </section>;
}
