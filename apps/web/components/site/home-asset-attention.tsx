"use client";

import { useState } from "react";
import { ArrowUpRight, ChartNoAxesCombined, Clock3, Newspaper, Orbit, RefreshCw } from "lucide-react";
import type { AttentionAssessmentFeedResponse } from "@rarebird/contracts";
import { homeAttentionEntries } from "@/lib/home-attention";
import { newsCoverage } from "@/lib/news-coverage";
import { useAttentionFeed } from "./use-attention-feed";
import "./home-asset-attention.css";

const utc = (value: string) => new Date(value).toISOString().slice(11, 16) + " UTC";
const published = (value: string) => new Date(value).toLocaleDateString("en-US", { month: "short", day: "numeric", timeZone: "UTC" }) + " · " + utc(value);
const percent = (value: number) => `${value > 0 ? "+" : ""}${value.toFixed(2)}%`;

export function HomeAssetAttentionPanel({ asset, data, now, loading = false, failed = false, onRefresh }: {
  asset: "equity" | "crypto"; data: AttentionAssessmentFeedResponse | null; now: number;
  loading?: boolean; failed?: boolean; onRefresh?: () => void;
}) {
  const crypto = asset === "crypto", name = crypto ? "Crypto" : "Stock", path = crypto ? "/app/crypto" : "/app/stocks";
  const current = !failed && data && data.status !== "unavailable" && Date.parse(data.generated_at) <= now && Date.parse(data.valid_until) > now ? data : null;
  const entries = homeAttentionEntries(current, asset, now);
  const state = loading ? "loading" : failed || !current ? "error" : "ready";
  return <section className="home-attention-panel" data-asset={asset} data-state={state} id={crypto ? "crypto-attention" : "stock-attention"} aria-labelledby={`${asset}-attention-title`} aria-busy={loading}>
    <header className="home-attention-panel-head" data-reveal>
      <div className="home-attention-identity"><span className="home-attention-icon">{crypto ? <Orbit size={22} aria-hidden="true" /> : <ChartNoAxesCombined size={22} aria-hidden="true" />}</span><div><span className="home-attention-eyebrow">{crypto ? "Digital assets" : "Public companies"}</span><h3 id={`${asset}-attention-title`}>{name} attention</h3></div></div>
      <a className="home-attention-explore" href={path} aria-label={`Open ${crypto ? "crypto" : "stocks"} workspace`}>Explore <ArrowUpRight size={15} aria-hidden="true" /></a>
    </header>
    <div className="home-attention-statusbar"><span role="status"><i aria-hidden="true" />{loading ? "Reading feed…" : !current ? "Snapshot unavailable" : newsCoverage(current, now).summary}</span><button type="button" disabled={loading} onClick={onRefresh} aria-label={`Refresh ${name.toLowerCase()} attention`}><RefreshCw size={12} aria-hidden="true" />Refresh</button></div>
    {loading && !entries.length ? <div className="home-attention-skeletons" aria-hidden="true">{[0, 1, 2, 3].map(i => <div className="home-attention-skeleton" key={i}><span /><span /><span /></div>)}</div> : entries.length ? <ol className="home-attention-list" aria-label={`${name} attention findings`}>{entries.map(entry => {
      const href = `${path}?beat=${encodeURIComponent(entry.beat_id)}#asset-window`;
      const market = entry.market, move = market?.return_percent;
      const minutes = market ? (Date.parse(market.window_end) - Date.parse(market.window_start)) / 60_000 : 0;
      const windowLabel = minutes > 0 ? `${Number(minutes.toFixed(1))} min move` : "Observed move";
      return <li key={entry.id}><article className="home-attention-card" data-assessment-id={entry.assessment?.id}>
        <div className="home-attention-card-top"><a className="home-attention-asset" href={href}><span className="home-attention-monogram" aria-hidden="true">{entry.ticker.slice(0, 2)}</span><span><strong>{entry.ticker}</strong><small>{entry.label}</small></span></a>{entry.development ? <span className="home-attention-news-only">
          {entry.development.phase === "moving" ? "Move observed" : entry.development.pairing ? "Early signal"
            : entry.development.sample_watch || entry.development.price_watch ? "Price watch"
            : entry.development.phase === "follow_up" ? "Follow-up" : "Developing"}
        </span> : entry.assessment ? <span className="home-attention-score" title={`Saved attention priority, assessed ${published(entry.assessment.evaluated_at)}. Not a probability.`}>{entry.assessment.attention_score.toFixed(1)}<small>attention /100</small></span> : <span className="home-attention-news-only"><Newspaper size={12} aria-hidden="true" />News only</span>}</div>
        <h4><a href={href}>{entry.report?.title || entry.assessment?.what_changed || "Open saved finding"}</a></h4>
        <div className="home-attention-measure"><span>{entry.development?.sample_watch
          ? <><b>Under 0.5%</b><small>Range across {entry.development.sample_watch.observations.length} price samples</small></>
          : move != null ? <><b className={move > 0 ? "gain" : move < 0 ? "loss" : ""}>{percent(move)}</b><small>{windowLabel}</small></> : <small>No current move measurement</small>}</span><a href={href} aria-label={`Inspect ${entry.ticker} evidence`}>Inspect evidence <ArrowUpRight size={13} aria-hidden="true" /></a></div>
        <footer>{entry.report ? <><a href={entry.report.url} target="_blank" rel="noopener noreferrer">{entry.report.source.trim() || "Original report"}<ArrowUpRight size={10} aria-hidden="true" /></a><span>Published <time dateTime={entry.report.published_at}>{published(entry.report.published_at)}</time></span></> : <><span>{market ? <a href={market.source_url} target="_blank" rel="noopener noreferrer">{market.source.trim() || "Market source"}<ArrowUpRight size={10} aria-hidden="true" /></a> : "Source details in asset view"}</span><span>No eligible matched headline</span></>}</footer>
      </article></li>;
    })}</ol> : <div className="home-attention-empty"><Newspaper size={25} aria-hidden="true" /><h4>{!current ? "Waiting for fresh data." : "Nothing current in this preview."}</h4><p>{!current ? "The latest snapshot is unavailable or expired. Refresh to check again." : "No unexpired findings are available in this snapshot. Coverage may be partial."}</p><a href={path}>Open {crypto ? "crypto" : "stocks"} workspace<ArrowUpRight size={14} aria-hidden="true" /></a></div>}
    <footer className="home-attention-panel-foot"><span><Clock3 size={11} aria-hidden="true" />{current ? <>Snapshot <time dateTime={current.generated_at}>{utc(current.generated_at)}</time></> : "Waiting for a fresh snapshot"}</span><span>{entries.length ? `${entries.length} finding${entries.length === 1 ? "" : "s"} shown` : "Limited coverage"}</span></footer>
  </section>;
}

function AssetFeed({ asset }: { asset: "equity" | "crypto" }) {
  const [revision, setRevision] = useState(0);
  return <HomeAssetAttentionPanel asset={asset} {...useAttentionFeed(asset, revision, "expiry")} onRefresh={() => setRevision(value => value + 1)} />;
}

export default function HomeAssetAttention() {
  return <section className="flight-width home-asset-attention" id="asset-attention" aria-labelledby="asset-attention-title">
    <header className="home-attention-heading" data-reveal><div><span className="flight-kicker">Beyond the odds</span><h2 id="asset-attention-title">Stocks and crypto <span>in focus.</span></h2><p>Follow developing stories and check the latest price moves alongside the original reporting.</p></div><a className="home-attention-method" href="#prediction-engine">How TypeSafe AI works <ArrowUpRight size={16} aria-hidden="true" /></a></header>
    <div className="home-attention-panels"><AssetFeed asset="equity" /><AssetFeed asset="crypto" /></div>
    <p className="home-attention-disclaimer">Attention scores rank findings for research. A headline near a price move may be unrelated. <span>Read-only snapshots · Refresh does not run analysis.</span></p>
  </section>;
}
