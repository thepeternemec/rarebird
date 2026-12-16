"use client";

import { useEffect, useMemo, useState } from "react";
import { ExternalLink } from "lucide-react";
import "./markets-view.css";

type Outcome = { name: string; price: number };
type Market = { id: string; question: string; slug: string; category: string | null; end_date: string | null; resolution_source: string | null; volume_24h: number | null; liquidity: number | null; best_bid: number | null; best_ask: number | null; last_price: number | null; price_change_1d: number | null; price_change_1w: number | null; description: string | null; outcomes: Outcome[] };
type NewsItem = { title: string; url: string; source: string; published_at: string; materiality: number | null };

const money = (value: number | null | undefined) => value == null || !Number.isFinite(value) ? "—" : new Intl.NumberFormat("en-US", { notation: "compact", maximumFractionDigits: 1 }).format(value);
const when = (iso: string | null | undefined) => { if (!iso) return "—"; const ms = Date.now() - Date.parse(iso); if (!Number.isFinite(ms) || ms < 0) return "—"; const min = Math.round(ms / 60000); return min < 1 ? "just now" : min < 60 ? `${min}m ago` : `${Math.round(min / 60)}h ago`; };
const tokens = (text: string) => new Set(text.toLowerCase().replace(/[^a-z0-9\s]/g, " ").split(/\s+/).filter(word => word.length > 2 && !["the","and","for","will","this","that","with","from","what","when","after","before","have","has","does","their","there"].includes(word)));
function matchScore(market: Market, news: NewsItem): number {
  const q = tokens(market.question), t = tokens(news.title);
  let shared = 0; for (const word of t) if (q.has(word)) shared++;
  return shared;
}

export default function MarketsView() {
  const [markets, setMarkets] = useState<Market[] | null>(null);
  const [saved, setSaved] = useState<NewsItem[]>([]);
  const [headlines, setHeadlines] = useState<NewsItem[]>([]);
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    let alive = true;
    fetch("/api/markets").then(r => r.json()).then(body => { if (alive) setMarkets(body.markets ?? null); }).catch(() => { if (alive) setFailed(true); });
    fetch("/api/public/snapshots/attention?limit=20").then(r => r.json()).then(body => { if (!alive) return; const rows = (body.news_discoveries ?? []).map((n: { report: { title: string; url: string; source: string; published_at: string; materiality: number } }) => ({ title: n.report.title, url: n.report.url, source: n.report.source, published_at: n.report.published_at, materiality: n.report.materiality })); setSaved(rows); }).catch(() => {});
    fetch("/api/markets/news").then(r => r.json()).then(body => { if (!alive) return; setHeadlines((body.headlines ?? []).map((h: { title: string; url: string; source: string; published_at: string }) => ({ ...h, materiality: null }))); }).catch(() => {});
    return () => { alive = false; };
  }, []);
  const news = useMemo(() => { const seen = new Set<string>(); const out: NewsItem[] = []; for (const item of [...headlines, ...saved]) { const key = item.title.toLowerCase(); if (seen.has(key)) continue; seen.add(key); out.push(item); } return out; }, [headlines, saved]);
  const rows = useMemo(() => markets?.map(market => {
    const best = news.map(n => ({ n, s: matchScore(market, n) })).filter(x => x.s > 0).sort((a, b) => b.s - a.s)[0];
    return { market, news: best?.s ? best.n : null };
  }).sort((a, b) => (b.market.volume_24h ?? 0) - (a.market.volume_24h ?? 0)) ?? [], [markets, news]);
  const sorted = rows;
  const withNews = rows.filter(row => row.news).length;

  return <section className="pm-view" aria-labelledby="pm-title">
    <header className="pm-head">
      <div><span className="pm-eyebrow">Prediction markets</span><h2 id="pm-title">Polymarket, with the news attached.</h2><p>Live public markets matched against Rarebird's saved reporting and fresh headlines. Guidance is a point-in-time heuristic, not a calibrated forecast.</p></div>
      <span className="pm-status" role="status">{markets === null ? (failed ? "Market feed unavailable" : "Reading markets…") : `${sorted.length} markets · ${withNews} with related news`}</span>
    </header>
    {failed ? <p className="pm-empty">The Polymarket feed could not be read. It is a free public feed; try again in a moment.</p>
      : markets === null ? <p className="pm-empty">Loading live Polymarket markets…</p>
      : <ol className="pm-grid">
        {sorted.map(({ market, news: match }) => <li key={market.id} className="pm-card">
          <header className="pm-card-head"><span className="pm-cat">{market.category ?? "Market"}</span><span className="pm-vol">{money(market.volume_24h)} 24h vol</span></header>
          <h3 className="pm-question">{market.question}</h3>
          <div className="pm-outcomes">{market.outcomes.map((outcome, index) => <div key={outcome.name} className="pm-outcome" data-top={index === 0 ? "true" : undefined}><span className="pm-outcome-name">{outcome.name}</span><span className="pm-outcome-bar"><i style={{ width: `${Math.max(2, Math.min(100, outcome.price * 100))}%` }} /></span><span className="pm-outcome-price">{Math.round(outcome.price * 100)}%</span></div>)}</div>
          <div className="pm-range"><span>Range {market.best_bid != null && market.best_ask != null ? `${Math.round(market.best_bid * 100)}–${Math.round(market.best_ask * 100)}%` : "—"}</span><span className="pm-move" data-move={market.price_change_1d == null ? "flat" : Math.abs(market.price_change_1d) >= .02 ? (market.price_change_1d > 0 ? "up" : "down") : "flat"}>{market.price_change_1d == null ? "24h move —" : `${market.price_change_1d >= 0 ? "+" : ""}${(market.price_change_1d * 100).toFixed(1)}% 24h`}</span></div>
          {match ? <div className="pm-guidance"><span className="pm-guidance-label">Related news · {match.source}</span><p>{match.title}</p><div className="pm-guidance-meta"><a href={match.url} target="_blank" rel="noreferrer">Open source <ExternalLink size={13} aria-hidden="true" /></a><span>Published {when(match.published_at)}</span>{match.materiality != null && <span>Materiality {(match.materiality * 100).toFixed(0)}%</span>}</div><small>{market.price_change_1d != null && Math.abs(market.price_change_1d) < .02 ? "Market has barely moved in 24h — it may not have priced this in yet." : market.price_change_1d != null ? `Market already moved ${(market.price_change_1d * 100).toFixed(1)}% in 24h.` : "Timestamped history is needed to confirm whether this market has already reacted."}</small></div> : <p className="pm-no-news">No saved reporting matched this question yet.</p>}
          <footer className="pm-card-foot"><span>Closes {market.end_date ? new Date(market.end_date).toLocaleDateString() : "—"}</span>{market.resolution_source && <span>Resolves via {market.resolution_source.replace(/^https?:\/\//, "").split("/")[0]}</span>}</footer>
        </li>)}
      </ol>}
    <p className="pm-disclaimer">Data: Polymarket gamma public feed and Google News RSS search. Prices are point-in-time and may be minutes stale. Rarebird does not place trades; this view helps a user investigate, not bet.</p>
  </section>;
}
