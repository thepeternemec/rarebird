"use client";

import { ArrowUpRight } from "lucide-react";
import { useAttentionFeed } from "@/components/site/use-attention-feed";

function change(value: number | null | undefined) {
  if (value == null || !Number.isFinite(value)) return <span>—</span>;
  return <span className={value > 0 ? "gain" : value < 0 ? "loss" : ""}>{value > 0 ? "+" : ""}{value.toFixed(2)}%</span>;
}

export default function CryptoFeed() {
  const { data, failed, loading, now } = useAttentionFeed("crypto", 0, "expiry");
  const current = data && data.status !== "unavailable" && Date.parse(data.valid_until) > now ? data : null;
  const ranked = current?.ranking.filter(r => Date.parse(r.expires_at) > now && Date.parse(r.evaluated_at) <= now) ?? [];
  const news = current?.news_discoveries?.filter(r => r.asset === "crypto" && Date.parse(r.expires_at) > now && Date.parse(r.report.published_at) <= now) ?? [];
  const rows = [...new Map([...ranked, ...news].map(r => [r.beat_id, r])).values()].slice(0, 5);
  return <section id="signals" className="flight-width quote-board" aria-labelledby="signals-title">
    <header>
      <h2 id="signals-title">Crypto signals</h2>
      <span role="status">{current ? <>Updated <time dateTime={current.generated_at}>{new Date(current.generated_at).toISOString().slice(11,16)} UTC</time>{current.status === "partial" && " · Partial coverage"}</> : loading ? "Checking feed…" : "Feed unavailable"}</span>
      <a href="/app/crypto">View all <ArrowUpRight size={15} aria-hidden="true" /></a>
    </header>
    {rows.length ? <>
      <div className="quote-row quote-labels"><span>Asset</span><span>Latest evidence</span><span>Move</span><span>24h</span><span>Attention</span></div>
      {rows.map(row => {
        const rank = ranked.find(r => r.beat_id === row.beat_id);
        const market = rank?.market && Date.parse(rank.market.expires_at) > now ? rank.market : null;
        const report = news.find(n => n.beat_id === row.beat_id)?.report ?? rank?.news.find(n => n.report_id === rank.lead_report_id);
        const minutes = market && Math.round((Date.parse(market.window_end) - Date.parse(market.window_start)) / 60000);
        return <a className="quote-row" key={row.beat_id} href={`/app/crypto?beat=${encodeURIComponent(row.beat_id)}`}>
          <span className="quote-name"><strong>{row.ticker}</strong><small>{row.label}</small></span>
          <span className="quote-story">{report ? <>{report.title}<small>{report.source}</small></> : market ? <>{market.unusual ? "Unusual price move" : "Price movement"}<small>{market.source} · No matched headline</small></> : "No current measurement"}</span>
          <span>{change(market?.return_percent)}{minutes ? <small>{minutes} min</small> : null}</span>
          <span>{change(market?.context_24h_return_percent)}<small>24h</small></span>
          <span>{rank ? rank.attention_score.toFixed(1) : "—"}{rank ? <><small className="unit">/ 100</small><small className="mobile-label">Attention</small></> : <small>News only</small>}</span>
        </a>;
      })}
      <p>Attention measures what merits a closer look. A nearby headline may be unrelated to the move.</p>
    </> : <p>{loading ? <span className="rb-loading-mark">Loading recent findings…</span> : failed || !current ? "No fresh snapshot available. Check back after the next update." : "No current crypto findings meet the signal criteria."}</p>}
  </section>;
}
