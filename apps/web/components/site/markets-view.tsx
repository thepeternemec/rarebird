"use client";

import { useEffect, useMemo, useState } from "react";
import { ArrowUpRight, ExternalLink, Search } from "lucide-react";
import "./markets-view.css";

type Outcome = { name: string; price: number };
type Market = { id: string; question: string; slug: string; category: string | null; end_date: string | null; resolution_source: string | null; volume_24h: number | null; liquidity: number | null; best_bid: number | null; best_ask: number | null; last_price: number | null; price_change_1d: number | null; price_change_1w: number | null; description: string | null; outcomes: Outcome[] };
type NewsItem = { title: string; url: string; source: string; published_at: string; materiality: number | null };

const money = (value: number | null | undefined) => value == null || !Number.isFinite(value) ? "—" : new Intl.NumberFormat("en-US", { notation: "compact", maximumFractionDigits: 1 }).format(value);
const pct = (value: number | null | undefined) => value == null || !Number.isFinite(value) ? "—" : `${Math.round(value * 100)}%`;
const move = (value: number | null | undefined) => value == null || !Number.isFinite(value) ? "—" : `${value >= 0 ? "+" : ""}${(value * 100).toFixed(1)}%`;
const when = (iso: string | null | undefined) => { if (!iso) return "—"; const ms = Date.now() - Date.parse(iso); if (!Number.isFinite(ms) || ms < 0) return "—"; const min = Math.round(ms / 60000); return min < 1 ? "just now" : min < 60 ? `${min}m ago` : `${Math.round(min / 60)}h ago`; };
const tokens = (text: string) => new Set(text.toLowerCase().replace(/[^a-z0-9\s]/g, " ").split(/\s+/).filter(word => word.length > 2 && !["the","and","for","will","this","that","with","from","what","when","after","before","have","has","does","their","there"].includes(word)));
const SPORTS = /\b(nfl|nba|mlb|nhl|wnba|tennis|soccer|football|basketball|baseball|hockey|cricket|ufc|boxing|olympic|premier league|champions league|la liga|serie a|bundesliga|formula 1|grand prix|vs\.?|game|team|league|cup|tournament|playoff|wimbledon|us open|australian open|french open|limoges|atp|wta)\b/i;
const isSports = (market: Market) => SPORTS.test(market.question) || /sport/i.test(market.category ?? "");
function matchScore(market: Market, news: NewsItem): number {
  const q = tokens(market.question), t = tokens(news.title);
  let shared = 0; for (const word of t) if (q.has(word)) shared++;
  return shared;
}
const topOutcome = (market: Market) => [...market.outcomes].sort((a, b) => b.price - a.price)[0];

export default function MarketsView() {
  const [markets, setMarkets] = useState<Market[] | null>(null);
  const [saved, setSaved] = useState<NewsItem[]>([]);
  const [headlines, setHeadlines] = useState<NewsItem[]>([]);
  const [failed, setFailed] = useState(false);
  const [query, setQuery] = useState("");
  const [mode, setMode] = useState<"all" | "news">("all");
  const [selectedId, setSelectedId] = useState<string | null>(null);

  useEffect(() => {
    let alive = true;
    fetch("/api/markets").then(r => r.json()).then(body => { if (alive) setMarkets(body.markets ?? null); }).catch(() => { if (alive) setFailed(true); });
    fetch("/api/public/snapshots/attention?limit=20").then(r => r.json()).then(body => { if (!alive) return; const rows = (body.news_discoveries ?? []).map((n: { report: { title: string; url: string; source: string; published_at: string; materiality: number } }) => ({ title: n.report.title, url: n.report.url, source: n.report.source, published_at: n.report.published_at, materiality: n.report.materiality })); setSaved(rows); }).catch(() => {});
    fetch("/api/markets/news").then(r => r.json()).then(body => { if (!alive) return; setHeadlines((body.headlines ?? []).map((h: { title: string; url: string; source: string; published_at: string }) => ({ ...h, materiality: null }))); }).catch(() => {});
    return () => { alive = false; };
  }, []);

  const news = useMemo(() => { const seen = new Set<string>(); const out: NewsItem[] = []; for (const item of [...headlines, ...saved]) { const key = item.title.toLowerCase(); if (seen.has(key)) continue; seen.add(key); out.push(item); } return out; }, [headlines, saved]);

  const rows = useMemo(() => (markets ?? []).map(market => {
    const best = news.map(n => ({ n, s: matchScore(market, n) })).filter(x => x.s > 0).sort((a, b) => b.s - a.s)[0];
    return { market, news: best?.s ? best.n : null };
  }).sort((a, b) => (b.market.volume_24h ?? 0) - (a.market.volume_24h ?? 0)), [markets, news]);

  const filtered = useMemo(() => rows.filter(({ market }) => {
    if (query && !market.question.toLowerCase().includes(query.toLowerCase())) return false;
    if (mode === "news" && isSports(market)) return false;
    return true;
  }), [rows, query, mode]);

  const selected = filtered.find(r => r.market.id === selectedId) ?? filtered[0] ?? null;
  const withNews = rows.filter(r => r.news).length;

  return <section className="pm-app" aria-labelledby="pm-title">
    <header className="pm-app-head">
      <div><span className="pm-eyebrow">Prediction markets</span><h1 id="pm-title">Markets, in one line.</h1><p>Live Polymarket odds, matched to the news that moves them.</p></div>
      <span className="pm-status" role="status">{markets === null ? (failed ? "Feed unavailable" : "Reading markets…") : `${rows.length} markets · ${withNews} with news`}</span>
    </header>

    <div className="pm-toolbar">
      <label className="pm-search"><Search size={16} aria-hidden="true" /><input value={query} onChange={e => setQuery(e.target.value)} placeholder="Search markets…" aria-label="Search markets" /></label>
      <div className="pm-tabs" role="tablist" aria-label="Market filter">
        <button type="button" role="tab" aria-selected={mode === "all"} onClick={() => setMode("all")}>All markets</button>
        <button type="button" role="tab" aria-selected={mode === "news"} onClick={() => setMode("news")}>News-driven</button>
      </div>
    </div>

    {failed ? <p className="pm-empty">The Polymarket feed could not be read. It is a free public feed; try again in a moment.</p>
      : markets === null ? <p className="pm-empty">Loading live Polymarket markets…</p>
      : <div className="pm-layout">
        <ol className="pm-list" aria-label="Markets">
          {filtered.map(({ market, news: match }) => {
            const top = topOutcome(market);
            return <li key={market.id}>
              <button type="button" className="pm-row" aria-pressed={selected?.market.id === market.id} onClick={() => setSelectedId(market.id)}>
                <span className="pm-row-main"><span className="pm-row-q">{market.question}</span><span className="pm-row-meta">{market.category ?? "Market"} · {money(market.volume_24h)} vol</span></span>
                <span className="pm-row-side"><span className="pm-row-pct">{pct(top?.price)}</span><span className="pm-row-move" data-up={market.price_change_1d != null && market.price_change_1d > 0 ? "true" : undefined} data-down={market.price_change_1d != null && market.price_change_1d < 0 ? "true" : undefined}>{move(market.price_change_1d)}</span>{match && <span className="pm-row-news" title="Related news" aria-label="Related news" />}</span>
              </button>
            </li>;
          })}
        </ol>

        <aside className="pm-detail" aria-label="Selected market detail">
          {selected ? <>
            <header className="pm-detail-head"><span className="pm-cat">{selected.market.category ?? "Market"}</span><a className="pm-open" href={`https://polymarket.com/market/${selected.market.slug}`} target="_blank" rel="noreferrer">Open on Polymarket <ArrowUpRight size={14} aria-hidden="true" /></a></header>
            <h2 className="pm-detail-q">{selected.market.question}</h2>
            <div className="pm-outcomes">{selected.market.outcomes.map((outcome, index) => <div key={outcome.name} className="pm-outcome" data-top={index === 0 ? "true" : undefined}><span className="pm-outcome-name">{outcome.name}</span><span className="pm-outcome-bar"><i style={{ width: `${Math.max(2, Math.min(100, outcome.price * 100))}%` }} /></span><span className="pm-outcome-price">{pct(outcome.price)}</span></div>)}</div>
            <dl className="pm-stats">
              <div><dt>Range (bid–ask)</dt><dd>{selected.market.best_bid != null && selected.market.best_ask != null ? `${Math.round(selected.market.best_bid * 100)}–${Math.round(selected.market.best_ask * 100)}%` : "—"}</dd></div>
              <div><dt>24h move</dt><dd data-up={selected.market.price_change_1d != null && selected.market.price_change_1d > 0 ? "true" : undefined} data-down={selected.market.price_change_1d != null && selected.market.price_change_1d < 0 ? "true" : undefined}>{move(selected.market.price_change_1d)}</dd></div>
              <div><dt>Volume 24h</dt><dd>{money(selected.market.volume_24h)}</dd></div>
              <div><dt>Closes</dt><dd>{selected.market.end_date ? new Date(selected.market.end_date).toLocaleDateString() : "—"}</dd></div>
            </dl>
            {selected.news ? <div className="pm-guidance"><span className="pm-guidance-label">Related news · {selected.news.source}</span><p>{selected.news.title}</p><div className="pm-guidance-meta"><a href={selected.news.url} target="_blank" rel="noreferrer">Open source <ExternalLink size={13} aria-hidden="true" /></a><span>Published {when(selected.news.published_at)}</span>{selected.news.materiality != null && <span>Materiality {Math.round(selected.news.materiality * 100)}%</span>}</div><small>{selected.market.price_change_1d != null && Math.abs(selected.market.price_change_1d) < .02 ? "Market has barely moved in 24h — it may not have priced this in yet." : selected.market.price_change_1d != null ? `Market already moved ${move(selected.market.price_change_1d)} in 24h.` : "Timestamped history is needed to confirm whether this market has already reacted."}</small></div> : <p className="pm-no-news">No saved reporting matched this question yet.</p>}
            <section className="pm-rule"><h3>Resolution rule</h3><p>{selected.market.description ?? "Resolution text is not available from the feed."}</p></section>
            {selected.market.resolution_source && <p className="pm-source">Resolves via {selected.market.resolution_source}</p>}
          </> : <p className="pm-empty">Select a market to see its odds, news and resolution rule.</p>}
        </aside>
      </div>}
    <p className="pm-disclaimer">Data: Polymarket gamma public feed and Google News RSS search. Prices are point-in-time. Rarebird does not place trades and this is not betting advice.</p>
  </section>;
}
