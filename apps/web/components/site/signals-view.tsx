"use client";

import { useEffect, useMemo, useState } from "react";
import { ArrowUpRight, ExternalLink, Search } from "lucide-react";
import "./signals-view.css";

type Outcome = { name: string; price: number };
type Market = {
  id: string; question: string; slug: string; category: string | null; end_date: string | null; resolution_source: string | null;
  volume_24h: number | null; liquidity: number | null; best_bid: number | null; best_ask: number | null; last_price: number | null;
  price_change_1d: number | null; price_change_1w: number | null; description: string | null; outcomes: Outcome[];
  condition_id?: string | null; question_id?: string | null; clob_token_ids?: unknown[]; raw_outcomes?: unknown; raw_outcome_prices?: unknown; start_date?: string | null;
};
type Headline = { title: string; url: string; source: string; published_at: string };
type Judge = { model: string; request_hash: string; cached: boolean; summary: string; results: { headlines: { title: string; relevance: number }[]; unpriced_probability: number } };
type Row = { market: Market; headline: Headline | null; shared: string[] };

const money = (v: number | null | undefined) => v == null || !Number.isFinite(v) ? "—" : new Intl.NumberFormat("en-US", { notation: "compact", maximumFractionDigits: 1 }).format(v);
const pct = (v: number | null | undefined) => v == null || !Number.isFinite(v) ? "—" : v > 0 && v < .001 ? "<0.1%" : v > .999 && v < 1 ? ">99.9%" : `${Math.round(v * 1000) / 10}%`;
const move = (v: number | null | undefined) => v == null || !Number.isFinite(v) ? "—" : `${v >= 0 ? "+" : ""}${(v * 100).toFixed(1)}%`;
const when = (iso: string | null | undefined) => { if (!iso) return "—"; const ms = Date.now() - Date.parse(iso); if (!Number.isFinite(ms) || ms < 0) return "—"; const m = Math.round(ms / 60000); return m < 1 ? "just now" : m < 60 ? `${m}m ago` : `${Math.round(m / 60)}h ago`; };
const words = (t: string) => new Set(t.toLowerCase().replace(/[^a-z0-9\s]/g, " ").split(/\s+/).filter(w => w.length > 2 && !["the","and","for","will","this","that","with","from","what","when","after","before","have","has","does","their","there","new","2026","2027"].includes(w)));

const SPORTS = /\b(nfl|nba|mlb|nhl|wnba|tennis|soccer|football|basketball|baseball|hockey|cricket|ufc|boxing|olympic|premier league|champions league|formula 1|grand prix|vs\.?|game|team|league|cup|tournament|playoff|wimbledon|atp|wta)\b/i;
const isSports = (m: Market) => SPORTS.test(m.question) || /sport/i.test(m.category ?? "");
const TIER_A = ["reuters","bloomberg","financial times","ft","wall street journal","wsj","associated press","ap news","cnbc","bbc","the guardian","new york times","axios","politico"];
function sourceTier(source: string): "A" | "—" { const s = source.toLowerCase(); return TIER_A.some(x => s.includes(x)) ? "A" : "—"; }
function matched(market: Market, headline: Headline): string[] {
  const q = words(market.question), t = words(headline.title), shared: string[] = [];
  for (const w of t) if (q.has(w)) shared.push(w);
  return shared;
}

export default function SignalsView() {
  const [markets, setMarkets] = useState<Market[] | null>(null);
  const [headlines, setHeadlines] = useState<Headline[]>([]);
  const [failed, setFailed] = useState(false);
  const [selectedMode, setMode] = useState<"signals" | "markets" | null>(null);
  const [query, setQuery] = useState("");
  useEffect(() => {
    const term = new URLSearchParams(window.location.search).get("q")?.trim().slice(0, 80);
    if (term) { setQuery(term); setMode("markets"); }
  }, []);

  const [openId, setOpenId] = useState<string | null>(null);

  useEffect(() => {
    let alive = true;
    fetch("/api/markets").then(r => r.json()).then(b => { if (alive) setMarkets(b.markets ?? null); }).catch(() => { if (alive) setFailed(true); });
    fetch("/api/markets/news").then(r => r.json()).then(b => { if (alive) setHeadlines(b.headlines ?? []); }).catch(() => {});
    return () => { alive = false; };
  }, []);

  const rows: Row[] = useMemo(() => (markets ?? []).map(market => {
    let best: { h: Headline; shared: string[] } | null = null;
    for (const h of headlines) { const shared = matched(market, h); if (shared.length && (!best || shared.length > best.shared.length)) best = { h, shared }; }
    return { market, headline: best?.h ?? null, shared: best?.shared ?? [] };
  }).sort((a, b) => (b.market.volume_24h ?? 0) - (a.market.volume_24h ?? 0)), [markets, headlines]);

  const signals = useMemo(() => rows.filter(r => r.headline).filter(r => !isSports(r.market)).sort((a, b) => Date.parse(b.headline!.published_at) - Date.parse(a.headline!.published_at)), [rows]);
  const mode = selectedMode ?? (signals.length ? "signals" : "markets");
  const filtered = useMemo(() => (mode === "signals" ? signals : rows).filter(r => !query || r.market.question.toLowerCase().includes(query.toLowerCase()) || (r.headline?.title.toLowerCase().includes(query.toLowerCase()) ?? false)), [signals, rows, mode, query]);
  const movedCount = signals.filter(r => r.market.price_change_1d != null && Math.abs(r.market.price_change_1d) >= 0.02).length;

  return <section className="sg-app" aria-labelledby="sg-title">
    <header className="sg-head">
      <span className="sg-eyebrow">Prediction markets · news first</span>
      <h1 id="sg-title">Did the news move the odds?</h1>
      <p>Compare each headline with the Polymarket rules and the latest change in odds.</p>
    </header>

    <div className="sg-bar">
      <div className="sg-stats"><span><strong>{signals.length}</strong> news-matched signals</span><span><strong>{movedCount}</strong> moved · <strong>{signals.length - movedCount}</strong> other matches</span><span><strong>{rows.length}</strong> markets scanned</span></div>
      <div className="sg-controls"><label className="sg-search"><Search size={15} aria-hidden="true" /><input value={query} onChange={e => setQuery(e.target.value)} placeholder="Search news or markets" aria-label="Search" /></label><div className="sg-tabs" role="tablist"><button type="button" role="tab" aria-selected={mode === "signals"} onClick={() => setMode("signals")}>Signals</button><button type="button" role="tab" aria-selected={mode === "markets"} onClick={() => setMode("markets")}>All markets</button></div></div>
    </div>

    {failed ? <p className="sg-empty">The Polymarket feed is unavailable right now. Try again shortly.</p>
      : markets === null ? <p className="sg-empty">Loading live Polymarket markets…</p>
      : filtered.length === 0 ? <p className="sg-empty">No {mode === "signals" ? "news-matched signals" : "markets"} found.</p>
      : <ol className="sg-list" data-mode={mode}>
        {filtered.map(({ market, headline, shared }) => {
          const top = market.outcomes[0], open = openId === market.id, delta = market.price_change_1d;
          const moved = delta != null && Math.abs(delta) >= 0.02;
          return <li key={market.id} className={open ? "sg-signal sg-signal-open" : "sg-signal"}>
            <button type="button" className="sg-signal-btn" aria-expanded={open} onClick={() => setOpenId(open ? null : market.id)}>
              {mode === "markets" ? <>
                <span className="sg-news-meta">{market.category || "Polymarket"}</span>
                <span className="sg-news-title">{market.question}</span>
                <span className="sg-prices">
                  {market.outcomes.slice(0, 2).map(outcome => <span key={outcome.name}>
                    <span>{outcome.name}</span><strong>{pct(outcome.price)}</strong>
                  </span>)}
                </span>
                <span className="sg-card-footer">{headline ? "Related headline" : "Market details"} <ArrowUpRight size={15} aria-hidden="true" /></span>
              </> : headline && <>
                <span className="sg-news"><span className="sg-news-meta"><span className="sg-source" data-tier={sourceTier(headline.source)}>{headline.source}</span><span>{when(headline.published_at)}</span></span><span className="sg-news-title">{headline.title}</span></span>
                <span className="sg-arrow" aria-hidden="true">→</span>
                <span className="sg-mkt"><span className="sg-mkt-q">{market.question}</span><span className="sg-mkt-meta">
                  <span className="sg-odds">{top?.name} {pct(top?.price)}</span>
                  <span className="sg-move" data-up={delta != null && delta > 0 ? "true" : undefined} data-down={delta != null && delta < 0 ? "true" : undefined}>{move(delta)} 24h</span>
                  <span className="sg-pill" data-moved={moved ? "true" : undefined}>{delta == null ? "Change unavailable" : moved ? "Odds already moved" : "Small change"}</span>
                </span></span>
              </>}
            </button>
            {open && <SignalDetail market={market} headline={headline} shared={shared} />}
          </li>;
        })}
      </ol>}
    <p className="sg-foot">Data: Polymarket gamma public feed and Google News RSS. Source tier is a transparent editorial-reputation heuristic, not a calibrated credibility score. Rarebird does not place trades.</p>
  </section>;
}

function SignalDetail({ market: m, headline, shared }: { market: Market; headline: Headline | null; shared: string[] }) {
  const [judge, setJudge] = useState<Judge | null>(null);
  const [error, setError] = useState<string | null>(null);
  useEffect(() => {
    let alive = true;
    fetch("/api/markets/judge", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({
      market: { id: m.id, question: m.question, description: m.description, outcomes: m.outcomes.map(o => ({ name: o.name, price: o.price })), price_change_1d: m.price_change_1d, best_bid: m.best_bid, best_ask: m.best_ask, volume_24h: m.volume_24h, end_date: m.end_date },
      headlines: headline ? [{ title: headline.title, source: headline.source, published_at: headline.published_at, url: headline.url }] : [],
    }) }).then(async r => ({ ok: r.ok, body: await r.json() })).then(({ ok, body }) => {
      if (!alive) return;
      if (ok) setJudge(body as Judge); else setError(String(body?.error ?? "unavailable"));
    }).catch(() => { if (alive) setError("unavailable"); });
    return () => { alive = false; };
  }, [m.id]);

  return <div className="sg-detail">
    <div className="sg-detail-grid">
      <div className="sg-block"><h3>Odds</h3><dl className="sg-kv">{m.outcomes.map(o => <div key={o.name}><dt>{o.name}</dt><dd>{pct(o.price)}</dd></div>)}<div><dt>Range (bid–ask)</dt><dd>{m.best_bid != null && m.best_ask != null ? `${Math.round(m.best_bid * 100)}–${Math.round(m.best_ask * 100)}%` : "—"}</dd></div><div><dt>24h move</dt><dd>{move(m.price_change_1d)}</dd></div><div><dt>Volume 24h</dt><dd>{money(m.volume_24h)}</dd></div><div><dt>Closes</dt><dd>{m.end_date ? new Date(m.end_date).toLocaleDateString() : "—"}</dd></div></dl></div>
      <div className="sg-block"><h3>Resolution rule</h3><p className="sg-rule">{m.description ?? "Resolution text not available."}</p>{m.resolution_source && <p className="sg-source-url">Resolves via {m.resolution_source}</p>}</div>
    </div>

    <div className="sg-block sg-trust"><h3>Source trust</h3><p>{headline ? <><strong>{headline.source}</strong> — tier {sourceTier(headline.source)} (editorial reputation heuristic). Matched on {shared.length} shared word{shared.length === 1 ? "" : "s"}: <em>{shared.join(", ")}</em>.</> : "No matched headline."}</p></div>

    <div className="sg-block sg-judge">
      <h3>TypeSafe AI · does this news move the market?</h3>
      {judge ? <><p className="sg-judge-summary">{judge.summary}</p><ul className="sg-judge-rows">{judge.results.headlines.map(h => <li key={h.title}><span>{h.title}</span><span>{Math.round(h.relevance * 100)}% relevant</span></li>)}</ul><p className="sg-provenance">{judge.model} · {judge.cached ? "cached" : "fresh"} · {judge.request_hash.slice(0, 12)}</p></> : <p className="sg-muted">{error === "daily_cap_reached" ? "Daily TypeSafe analysis cap reached." : error === "typesafe_not_configured" ? "TypeSafe not configured on this deployment." : error ? "TypeSafe analysis unavailable." : "TypeSafe is reading this story against the market…"}</p>}
    </div>

    <div className="sg-block sg-block-wide"><h3>Market data &amp; metadata</h3><dl className="sg-kv sg-kv-multi">
      <div><dt>Market ID</dt><dd>{m.id}</dd></div><div><dt>Slug</dt><dd>{m.slug}</dd></div><div><dt>Category</dt><dd>{m.category ?? "—"}</dd></div><div><dt>Liquidity</dt><dd>{money(m.liquidity)}</dd></div><div><dt>Best bid / ask</dt><dd>{m.best_bid ?? "—"} / {m.best_ask ?? "—"}</dd></div><div><dt>Moves 1d / 1w</dt><dd>{move(m.price_change_1d)} / {move(m.price_change_1w)}</dd></div><div><dt>Condition ID</dt><dd className="sg-mono">{m.condition_id ?? "—"}</dd></div><div><dt>Question ID</dt><dd className="sg-mono">{m.question_id ?? "—"}</dd></div><div><dt>CLOB tokens</dt><dd>{m.clob_token_ids?.length ?? 0}</dd></div><div><dt>Raw outcomes</dt><dd>{JSON.stringify(m.raw_outcomes)}</dd></div><div><dt>Raw prices</dt><dd>{JSON.stringify(m.raw_outcome_prices)}</dd></div>
    </dl><details className="sg-raw"><summary>Raw Polymarket payload</summary><pre>{JSON.stringify(m, null, 2)}</pre></details></div>
    <a className="sg-open" href={`https://polymarket.com/market/${m.slug}`} target="_blank" rel="noreferrer">Open on Polymarket <ArrowUpRight size={14} aria-hidden="true" /></a>
  </div>;
}
