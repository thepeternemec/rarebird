"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { ArrowUpRight, ExternalLink, Search } from "lucide-react";
import "./markets-view.css";

type Outcome = { name: string; price: number };
type Market = {
  id: string; question: string; slug: string; category: string | null;
  start_date: string | null; end_date: string | null; resolution_source: string | null;
  volume_24h: number | null; volume: number | null; volume_1w: number | null; volume_1mo: number | null;
  liquidity: number | null; spread: number | null; best_bid: number | null; best_ask: number | null; last_price: number | null;
  price_change_1d: number | null; price_change_1w: number | null; price_change_1mo: number | null; price_change_1y: number | null;
  active: boolean | null; closed: boolean | null; archived: boolean | null; accepting_orders: boolean | null; neg_risk: boolean | null;
  condition_id: string | null; question_id: string | null; clob_token_ids: unknown[];
  description: string | null; outcomes: Outcome[]; raw_outcomes: unknown; raw_outcome_prices: unknown;
  created_at: string | null; updated_at: string | null;
};
type NewsItem = { title: string; url: string; source: string; published_at: string; materiality: number | null; feed: "Google News RSS" | "Rarebird snapshot" };
type FeedMeta = { source?: string; source_url?: string; generated_at?: string; valid_until?: string; count?: number };
type CompanyNews = { beat_id: string; ticker: string; label: string; asset: string; report: { title: string; url: string; source: string; published_at: string }; known_at?: string; expires_at?: string };
type AssessmentRow = { id: string; beat_id: string; ticker: string; label: string; asset: string; attention_score: number; what_changed: string; why_now?: string; finding: string };

const money = (value: number | null | undefined) => value == null || !Number.isFinite(value) ? "—" : new Intl.NumberFormat("en-US", { notation: "compact", maximumFractionDigits: 1 }).format(value);
const pct = (value: number | null | undefined) => value == null || !Number.isFinite(value) ? "—" : `${Math.round(value * 100)}%`;
const move = (value: number | null | undefined) => value == null || !Number.isFinite(value) ? "—" : `${value >= 0 ? "+" : ""}${(value * 100).toFixed(1)}%`;
const when = (iso: string | null | undefined) => { if (!iso) return "—"; const ms = Date.now() - Date.parse(iso); if (!Number.isFinite(ms) || ms < 0) return "—"; const min = Math.round(ms / 60000); return min < 1 ? "just now" : min < 60 ? `${min}m ago` : `${Math.round(min / 60)}h ago`; };
const clock = (iso: string | null | undefined) => iso && Number.isFinite(Date.parse(iso)) ? new Date(iso).toLocaleTimeString(undefined, { hour: "2-digit", minute: "2-digit", second: "2-digit", timeZoneName: "short" }) : "—";
const tokens = (text: string) => new Set(text.toLowerCase().replace(/[^a-z0-9\s]/g, " ").split(/\s+/).filter(word => word.length > 2 && !["the","and","for","will","this","that","with","from","what","when","after","before","have","has","does","their","there"].includes(word)));
const SPORTS = /\b(nfl|nba|mlb|nhl|wnba|tennis|soccer|football|basketball|baseball|hockey|cricket|ufc|boxing|olympic|premier league|champions league|la liga|serie a|bundesliga|formula 1|grand prix|vs\.?|game|team|league|cup|tournament|playoff|wimbledon|us open|australian open|french open|limoges|atp|wta)\b/i;
const isSports = (market: Market) => SPORTS.test(market.question) || /sport/i.test(market.category ?? "");
function match(market: Market, news: NewsItem): { score: number; shared: string[] } {
  const q = tokens(market.question), t = tokens(news.title);
  const shared: string[] = []; for (const word of t) if (q.has(word)) shared.push(word);
  return { score: shared.length, shared };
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
  const detailRef = useRef<HTMLElement | null>(null);
  const toggle = (id: string) => setSelectedId(current => current === id ? null : id);
  const [marketsMeta, setMarketsMeta] = useState<FeedMeta>({});
  const [newsMeta, setNewsMeta] = useState<FeedMeta>({});
  const [snapshotMeta, setSnapshotMeta] = useState<FeedMeta>({});
  const [companies, setCompanies] = useState<CompanyNews[]>([]);
  const [assessments, setAssessments] = useState<AssessmentRow[]>([]);

  useEffect(() => {
    let alive = true;
    fetch("/api/markets").then(r => r.json()).then(body => {
      if (!alive) return;
      setMarkets(body.markets ?? null);
      setMarketsMeta({ source: body.source, source_url: body.source_url, generated_at: body.generated_at, count: body.count });
    }).catch(() => { if (alive) setFailed(true); });
    fetch("/api/public/snapshots/attention?limit=20").then(r => r.json()).then(body => {
      if (!alive) return;
      const rows: NewsItem[] = (body.news_discoveries ?? []).map((n: { report: { title: string; url: string; source: string; published_at: string; materiality: number } }) => ({ title: n.report.title, url: n.report.url, source: n.report.source, published_at: n.report.published_at, materiality: n.report.materiality, feed: "Rarebird snapshot" }));
      setSaved(rows);
      setSnapshotMeta({ generated_at: body.generated_at, valid_until: body.valid_until });
      setCompanies(body.news_discoveries ?? []);
      setAssessments(body.ranking ?? []);
    }).catch(() => {});
    fetch("/api/markets/news").then(r => r.json()).then(body => {
      if (!alive) return;
      const rows: NewsItem[] = (body.headlines ?? []).map((h: { title: string; url: string; source: string; published_at: string }) => ({ ...h, materiality: null, feed: "Google News RSS" }));
      setHeadlines(rows);
      setNewsMeta({ source: body.source, generated_at: body.generated_at, count: body.count });
    }).catch(() => {});
    return () => { alive = false; };
  }, []);

  const news = useMemo(() => { const seen = new Set<string>(); const out: NewsItem[] = []; for (const item of [...headlines, ...saved]) { const key = item.title.toLowerCase(); if (seen.has(key)) continue; seen.add(key); out.push(item); } return out; }, [headlines, saved]);

  const rows = useMemo(() => (markets ?? []).map(market => {
    const best = news.map(n => ({ n, ...match(market, n) })).filter(x => x.score > 0).sort((a, b) => b.score - a.score)[0];
    return { market, news: best?.score ? best.n : null, match: best?.score ? best : null };
  }).sort((a, b) => (b.market.volume_24h ?? 0) - (a.market.volume_24h ?? 0)), [markets, news]);

  const filtered = useMemo(() => rows.filter(({ market }) => {
    if (query && !market.question.toLowerCase().includes(query.toLowerCase())) return false;
    if (mode === "news" && isSports(market)) return false;
    return true;
  }), [rows, query, mode]);

  const selected = filtered.find(r => r.market.id === selectedId) ?? filtered[0] ?? null;
  const withNews = rows.filter(r => r.news).length;
  const m = selected?.market;

  return <section className="pm-app" aria-labelledby="pm-title">
    <header className="pm-app-head">
      <div><span className="pm-eyebrow">Market attention</span><h1 id="pm-title">Prediction markets and companies, in one view.</h1><p>Live Polymarket odds and company news, both with the data and provenance attached.</p></div>
      <span className="pm-status" role="status">{markets === null ? (failed ? "Feed unavailable" : "Reading markets…") : `${rows.length} markets · ${withNews} with news`}</span>
    </header>

    <div className="pm-toolbar">
      <label className="pm-search"><Search size={16} aria-hidden="true" /><input value={query} onChange={e => setQuery(e.target.value)} placeholder="Search markets…" aria-label="Search markets" /></label>
      <div className="pm-tabs" role="tablist" aria-label="Market filter">
        <button type="button" role="tab" aria-selected={mode === "all"} onClick={() => setMode("all")}>All markets</button>
        <button type="button" role="tab" aria-selected={mode === "news"} onClick={() => setMode("news")}>News-driven</button>
      </div>
    </div>

    {failed || (markets && markets.length === 0) ? <section className="pm-fallback" aria-label="Company attention">
      <div className="pm-fallback-head"><span className="pm-eyebrow">Polymarket feed unavailable</span><p>Showing company attention instead — the same stocks and crypto news, with no prediction markets attached.</p></div>
      {companies.length || assessments.length ? <CompanyAttention companies={companies} assessments={assessments} /> : <p className="pm-empty">No company attention is available right now either.</p>}
    </section>
      : markets === null ? <p className="pm-empty">Loading live Polymarket markets…</p>
      : <div className="pm-list-wrap">
        <ol className="pm-list" aria-label="Markets">
          {filtered.map(entry => {
            const { market } = entry;
            const top = topOutcome(market);
            const open = selectedId === market.id;
            return <li key={market.id} className={open ? "pm-item pm-item-open" : "pm-item"}>
              <button type="button" className="pm-row" aria-expanded={open} aria-pressed={open} onClick={() => toggle(market.id)}>
                <span className="pm-row-main"><span className="pm-row-q">{market.question}</span><span className="pm-row-meta">{market.category ?? "Market"} · {money(market.volume_24h)} vol</span></span>
                <span className="pm-row-side"><span className="pm-row-pct">{pct(top?.price)}</span><span className="pm-row-move" data-up={market.price_change_1d != null && market.price_change_1d > 0 ? "true" : undefined} data-down={market.price_change_1d != null && market.price_change_1d < 0 ? "true" : undefined}>{move(market.price_change_1d)}</span>{entry.news && <span className="pm-row-news" title="Related news" aria-label="Related news" />}</span>
              </button>
              {open && <EventDetail entry={entry} headlines={news.slice(0, 6)} marketsMeta={marketsMeta} newsMeta={newsMeta} snapshotMeta={snapshotMeta} />}
            </li>;
          })}
        </ol>
      </div>}
    {markets && markets.length > 0 && (companies.length || assessments.length) ? <section className="pm-companies" aria-label="Company attention">
      <div className="pm-fallback-head"><span className="pm-eyebrow">Company attention</span><p>Stocks and crypto news and assessments from the same feed — one line each.</p></div>
      <CompanyAttention companies={companies} assessments={assessments} />
    </section> : null}
    <p className="pm-disclaimer">Data: Polymarket gamma public feed and Google News RSS search. Prices are point-in-time. Rarebird does not place trades and this is not betting advice.</p>
  </section>;
}

function CompanyAttention({ companies, assessments }: { companies: CompanyNews[]; assessments: AssessmentRow[] }) {
  return <div className="pm-company-grid">
    {companies.map(item => <a key={`${item.beat_id}:${item.report.title}`} className="pm-company" href={item.report.url} target="_blank" rel="noreferrer">
      <span className="pm-company-tag">{item.ticker} · {item.asset}</span>
      <span className="pm-company-title">{item.report.title}</span>
      <span className="pm-company-meta">{item.report.source} · {when(item.report.published_at)}</span>
    </a>)}
    {assessments.map(row => <a key={row.id} className="pm-company" href={`${row.asset === "crypto" ? "/app/crypto" : "/app/stocks"}?beat=${encodeURIComponent(row.beat_id)}`}>
      <span className="pm-company-tag">{row.ticker} · {row.asset} · {row.finding.replaceAll("_", " ")}</span>
      <span className="pm-company-title">{row.what_changed}</span>
      <span className="pm-company-meta">attention {row.attention_score.toFixed(1)} /100</span>
    </a>)}
  </div>;
}


type JudgeResult = { model: string; request_hash: string; request_id: string | null; cached: boolean; summary: string; results: { materiality: { index: number; label: string } | null; direction: { value: string } | null; confidence: { index: number; label: string } | null; unpriced_probability: number; headlines: { title: string; source: string; published_at: string; relevance: number }[]; relevant: { title: string }[] } };

function EventDetail({ entry, headlines, marketsMeta, newsMeta, snapshotMeta }: {
  entry: { market: Market; news: NewsItem | null; match: { score: number; shared: string[] } | null };
  headlines: NewsItem[]; marketsMeta: FeedMeta; newsMeta: FeedMeta; snapshotMeta: FeedMeta;
}) {
  const m = entry.market, selected = entry;
  const [judge, setJudge] = useState<JudgeResult | null>(null);
  const [judgeError, setJudgeError] = useState<string | null>(null);
  useEffect(() => {
    let alive = true;
    fetch("/api/markets/judge", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({
      market: { id: m.id, question: m.question, description: m.description, outcomes: m.outcomes.map(o => ({ name: o.name, price: o.price })), price_change_1d: m.price_change_1d, best_bid: m.best_bid, best_ask: m.best_ask, volume_24h: m.volume_24h, end_date: m.end_date },
      headlines: headlines.map(h => ({ title: h.title, source: h.source, published_at: h.published_at, url: h.url })),
    }) }).then(async r => ({ ok: r.ok, body: await r.json() })).then(({ ok, body }) => { if (!alive) return; if (ok) setJudge(body as JudgeResult); else setJudgeError(String(body?.error ?? "unavailable")); }).catch(() => { if (alive) setJudgeError("unavailable"); });
    return () => { alive = false; };
  }, [m.id]);
  return <div className="pm-detail" aria-label="Selected market detail">
    <header className="pm-detail-head"><span className="pm-cat">{m.category ?? "Market"}</span><a className="pm-open" href={`https://polymarket.com/market/${m.slug}`} target="_blank" rel="noreferrer">Open on Polymarket <ArrowUpRight size={14} aria-hidden="true" /></a></header>
    <h2 className="pm-detail-q">{m.question}</h2>
    <div className="pm-outcomes">{m.outcomes.map((outcome, index) => <div key={outcome.name} className="pm-outcome" data-top={index === 0 ? "true" : undefined}><span className="pm-outcome-name">{outcome.name}</span><span className="pm-outcome-bar"><i style={{ width: `${Math.max(2, Math.min(100, outcome.price * 100))}%` }} /></span><span className="pm-outcome-price">{pct(outcome.price)}</span></div>)}</div>
    <dl className="pm-stats">
      <div><dt>Range (bid–ask)</dt><dd>{m.best_bid != null && m.best_ask != null ? `${Math.round(m.best_bid * 100)}–${Math.round(m.best_ask * 100)}%` : "—"}</dd></div>
      <div><dt>24h move</dt><dd data-up={m.price_change_1d != null && m.price_change_1d > 0 ? "true" : undefined} data-down={m.price_change_1d != null && m.price_change_1d < 0 ? "true" : undefined}>{move(m.price_change_1d)}</dd></div>
      <div><dt>Volume 24h</dt><dd>{money(m.volume_24h)}</dd></div>
      <div><dt>Closes</dt><dd>{m.end_date ? new Date(m.end_date).toLocaleDateString() : "—"}</dd></div>
    </dl>
    {selected.news ? <div className="pm-guidance"><span className="pm-guidance-label">Related news · {selected.news.source}</span><p>{selected.news.title}</p><div className="pm-guidance-meta"><a href={selected.news.url} target="_blank" rel="noreferrer">Open source <ExternalLink size={13} aria-hidden="true" /></a><span>Published {when(selected.news.published_at)}</span>{selected.news.materiality != null && <span>Materiality {Math.round(selected.news.materiality * 100)}%</span>}</div><small>{m.price_change_1d != null && Math.abs(m.price_change_1d) < .02 ? "Market has barely moved in 24h — it may not have priced this in yet." : m.price_change_1d != null ? `Market already moved ${move(m.price_change_1d)} in 24h.` : "Timestamped history is needed to confirm whether this market has already reacted."}</small></div> : <p className="pm-no-news">No saved reporting matched this question yet.</p>}
    <section className="pm-meta" aria-label="Processed data and metadata">
      <h3>All data &amp; metadata</h3>
      <dl className="pm-meta-grid">
        <div><dt>Market ID</dt><dd>{m.id}</dd></div>
        <div><dt>Slug</dt><dd>{m.slug}</dd></div>
        <div><dt>Category</dt><dd>{m.category ?? "—"}</dd></div>
        <div><dt>Condition ID</dt><dd className="pm-mono">{m.condition_id ?? "—"}</dd></div>
        <div><dt>Question ID</dt><dd className="pm-mono">{m.question_id ?? "—"}</dd></div>
        <div><dt>CLOB token IDs</dt><dd className="pm-mono">{m.clob_token_ids.length}<span className="pm-muted"> tokens</span></dd></div>
        <div><dt>Outcomes (raw)</dt><dd>{JSON.stringify(m.raw_outcomes)}</dd></div>
        <div><dt>Outcome prices (raw)</dt><dd>{JSON.stringify(m.raw_outcome_prices)}</dd></div>
        <div><dt>Best bid / ask</dt><dd>{m.best_bid ?? "—"} / {m.best_ask ?? "—"}</dd></div>
        <div><dt>Spread</dt><dd>{m.spread ?? "—"}</dd></div>
        <div><dt>Last trade</dt><dd>{m.last_price ?? "—"}</dd></div>
        <div><dt>Volume total / 24h / 1w / 1mo</dt><dd>{money(m.volume)} / {money(m.volume_24h)} / {money(m.volume_1w)} / {money(m.volume_1mo)}</dd></div>
        <div><dt>Liquidity</dt><dd>{money(m.liquidity)}</dd></div>
        <div><dt>Moves 1d / 1w / 1mo / 1y</dt><dd>{move(m.price_change_1d)} / {move(m.price_change_1w)} / {move(m.price_change_1mo)} / {move(m.price_change_1y)}</dd></div>
        <div><dt>Start</dt><dd>{m.start_date ?? "—"}</dd></div>
        <div><dt>End</dt><dd>{m.end_date ?? "—"}</dd></div>
        <div><dt>Created / updated</dt><dd>{m.created_at ?? "—"} / {m.updated_at ?? "—"}</dd></div>
        <div><dt>Status</dt><dd>active {String(m.active)} · closed {String(m.closed)} · archived {String(m.archived)} · accepting orders {String(m.accepting_orders)} · neg risk {String(m.neg_risk)}</dd></div>
        <div><dt>Resolution source</dt><dd>{m.resolution_source ?? "—"}</dd></div>
      </dl>
      <dl className="pm-meta-grid">
        <div><dt>Polymarket feed</dt><dd>{marketsMeta.source ?? "Polymarket gamma"} · fetched {clock(marketsMeta.generated_at)}</dd></div>
        <div><dt>News feed</dt><dd>{newsMeta.source ?? "Google News RSS"} · fetched {clock(newsMeta.generated_at)} · {newsMeta.count ?? 0} headlines</dd></div>
        <div><dt>Rarebird snapshot</dt><dd>generated {clock(snapshotMeta.generated_at)} · valid until {clock(snapshotMeta.valid_until)}</dd></div>
        <div><dt>Matching method</dt><dd>{selected.match ? `${selected.match.score} shared token${selected.match.score === 1 ? "" : "s"}: ${selected.match.shared.join(", ")}` : "No token overlap with any loaded headline"}</dd></div>
        <div><dt>News item used</dt><dd>{selected.news ? `${selected.news.feed} · ${selected.news.source} · published ${selected.news.published_at}` : "—"}</dd></div>
      </dl>
      <details className="pm-raw"><summary>Raw Polymarket payload</summary><pre>{JSON.stringify(m, null, 2)}</pre></details>
    </section>
    <section className="pm-judge" aria-label="TypeSafe AI analysis">
      <span className="pm-guidance-label">TypeSafe AI · story fit &amp; bigger picture</span>
      {judge ? <>
        <p className="pm-judge-summary">{judge.summary}</p>
        <ul className="pm-judge-headlines">{judge.results.headlines.map(h => <li key={h.title}><span>{h.title}</span><span>{Math.round(h.relevance * 100)}% relevant</span></li>)}</ul>
        <p className="pm-judge-meta">{judge.model} · {judge.cached ? "cached" : "fresh"} · request {judge.request_hash.slice(0, 12)}</p>
      </> : <p className="pm-judge-wait">{judgeError === "daily_cap_reached" ? "Daily TypeSafe analysis cap reached. Try again tomorrow." : judgeError === "typesafe_not_configured" ? "TypeSafe is not configured on this deployment." : judgeError ? "TypeSafe analysis is unavailable right now." : "TypeSafe is reading the news against this market…"}</p>}
    </section>
    <section className="pm-rule"><h3>Resolution rule</h3><p>{m.description ?? "Resolution text is not available from the feed."}</p></section>
    {m.resolution_source && <p className="pm-source">Resolves via {m.resolution_source}</p>}
  </div>;
}
