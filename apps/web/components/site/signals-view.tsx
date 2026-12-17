"use client";

import { useEffect, useMemo, useState } from "react";
import { ArrowUpRight, ChevronDown, Search, Sparkles } from "lucide-react";
import "./signals-view.css";

type Outcome = { name: string; price: number };
type Market = {
  id: string; question: string; slug: string; category: string | null; end_date: string | null; resolution_source: string | null;
  volume_24h: number | null; liquidity: number | null; best_bid: number | null; best_ask: number | null;
  price_change_1d: number | null; description: string | null; outcomes: Outcome[];
};
type Headline = { title: string; url: string; source: string; published_at: string };
type Judge = { model: string; request_hash: string; cached: boolean; summary: string; results: { headlines: { title: string; relevance: number }[] } };
const analyses = new Map<string, Judge>();
const pct = (v: number | null | undefined) => v == null || !Number.isFinite(v) ? "—" : v > 0 && v < .001 ? "<0.1%" : v > .999 && v < 1 ? ">99.9%" : `${Math.round(v * 1000) / 10}%`;
const money = (v: number | null) => v == null ? "—" : new Intl.NumberFormat("en-US", { style: "currency", currency: "USD", notation: "compact", maximumFractionDigits: 1 }).format(v);
const move = (v: number | null) => v == null ? "—" : `${v > 0 ? "+" : ""}${(v * 100).toFixed(1)} pp`;
const bar = (v: number | undefined) => `${Math.max(0, Math.min(1, Number.isFinite(v) ? v! : 0)) * 100}%`;
function age(iso: string) {
  const minutes = Math.floor((Date.now() - Date.parse(iso)) / 60000);
  return !Number.isFinite(minutes) || minutes < 0 ? "Time unavailable" : minutes < 60 ? `${minutes}m ago` : minutes < 1440 ? `${Math.floor(minutes / 60)}h ago` : `${Math.floor(minutes / 1440)}d ago`;
}
const words = (text: string) => new Set(text.toLowerCase().replace(/[^a-z0-9\s]/g, " ").split(/\s+/).filter(w => w.length > 3 && !["will", "this", "that", "with", "from", "what", "when", "after", "before", "have", "their", "there", "2026", "2027"].includes(w)));
function candidate(market: Market, headlines: Headline[]) {
  const tokens = words(market.question);
  return headlines.map(h => ({ headline: h, overlap: [...words(h.title)].filter(w => tokens.has(w)).length })).filter(h => h.overlap >= 2).sort((a, b) => b.overlap - a.overlap)[0]?.headline ?? null;
}

export default function SignalsView() {
  const [markets, setMarkets] = useState<Market[] | null>(null);
  const [headlines, setHeadlines] = useState<Headline[]>([]);
  const [failed, setFailed] = useState(false);
  const [newsFailed, setNewsFailed] = useState(false);
  const [query, setQuery] = useState("");
  const [mode, setMode] = useState("all");
  const [openId, setOpenId] = useState<string | null>(null);
  const [revision, setRevision] = useState(0);
  const [received, setReceived] = useState<string | null>(null);
  useEffect(() => {
    const term = new URLSearchParams(window.location.search).get("q")?.trim().slice(0, 80);
    if (term) setQuery(term);
  }, []);
  useEffect(() => {
    const controller = new AbortController();
    setFailed(false);
    setNewsFailed(false);
    fetch("/api/markets", { signal: controller.signal }).then(async r => {
      if (!r.ok) throw new Error("markets_unavailable");
      const body = await r.json();
      if (!Array.isArray(body.markets)) throw new Error("markets_unavailable");
      setMarkets(body.markets); setReceived(new Date().toISOString());
    }).catch(() => { if (!controller.signal.aborted) setFailed(true); });
    fetch("/api/markets/news", { signal: controller.signal }).then(async r => {
      if (!r.ok) throw new Error("news_unavailable");
      const body = await r.json(); setHeadlines(Array.isArray(body.headlines) ? body.headlines : []);
    }).catch(() => { if (!controller.signal.aborted) setNewsFailed(true); });
    return () => controller.abort();
  }, [revision]);
  const rows = useMemo(() => (markets ?? []).map(market => ({ market, headline: candidate(market, headlines) })), [markets, headlines]);
  const filtered = rows.filter(({ market, headline }) => (mode !== "news" || headline) && `${market.question} ${headline?.title ?? ""}`.toLowerCase().includes(query.toLowerCase()));
  return <section className="sg-app" aria-labelledby="sg-title">
    <header className="sg-head"><div><span className="sg-eyebrow">Explore / Polymarket</span><h1 id="sg-title">Prediction markets</h1><p>The question. The odds. The news behind them.</p></div><button className="sg-refresh" onClick={() => setRevision(r => r + 1)}>Refresh data</button></header>
    <div className="sg-overview"><div><span>Markets in this snapshot</span><strong>{markets ? markets.length : "—"}</strong></div><div><span>24h volume · this snapshot</span><strong>{markets ? money(markets.reduce((s, m) => s + (m.volume_24h ?? 0), 0)) : "—"}</strong></div><div><span>Latest headlines</span><strong>{headlines.length || "—"}</strong></div><p>Research, not execution.<br /><span>AI runs only when you ask.</span></p></div>
    <div className="sg-layout"><div className="sg-market-panel">
      <div className="sg-toolbar"><div className="sg-tabs" aria-label="Market filter"><button aria-pressed={mode === "all"} onClick={() => setMode("all")}>All markets</button><button aria-pressed={mode === "news"} onClick={() => setMode("news")}>News candidates</button></div><label className="sg-search"><Search size={16} aria-hidden="true" /><input placeholder="Search markets" aria-label="Search markets" value={query} onChange={e => setQuery(e.target.value)} /></label></div>
      <div className="sg-table-label" aria-hidden="true"><span>Market / first outcome</span><span>Probability</span><span>24h change</span></div>
      {failed && <p className="sg-empty" role="status">Market data is unavailable. Use Refresh data to try again.{markets && " The last received snapshot is shown below."}</p>}
      {!markets && !failed ? <div className="sg-empty" role="status">Loading market snapshot…</div> : filtered.length === 0 && !failed ? <div className="sg-empty">No markets found. Try another search or All markets.</div> : <ol className="sg-list">{filtered.map(({ market: m, headline }, index) => {
        const top = m.outcomes[0];
        const open = openId === m.id;
        return <li key={m.id} className="sg-signal" data-open={open || undefined}><button className="sg-signal-btn" aria-expanded={open} aria-controls={`market-${m.id}`} onClick={() => setOpenId(open ? null : m.id)}><span className="sg-market-name"><span className="sg-number">{String(index + 1).padStart(2, "0")}</span><span><strong>{m.question}</strong><small>{top?.name ?? "Outcome unavailable"} <span>· {money(m.volume_24h)} vol{headline ? " · News candidate" : ""}</span></small></span></span><span className="sg-odds">{pct(top?.price)}<span className="sg-prob-track"><i style={{ width: bar(top?.price) }} /></span></span><span className="sg-change" data-direction={m.price_change_1d == null ? "flat" : m.price_change_1d > 0 ? "up" : m.price_change_1d < 0 ? "down" : "flat"}>{move(m.price_change_1d)}<ChevronDown size={14} aria-hidden="true" /></span></button>{open && <SignalDetail key={m.id} market={m} headline={headline} />}</li>;
      })}</ol>}
      <p className="sg-foot">Polymarket snapshot{received ? ` · Received ${new Date(received).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })}` : ""}. Changes are percentage points, not returns. A 24h move does not establish a reaction to a story.</p>
    </div><aside className="sg-news-panel" aria-label="Latest news"><header><h2>On the wire</h2><span>Google News RSS</span></header><p className="sg-news-intro">Real headlines. Open the source before drawing a conclusion.</p>{newsFailed ? <p className="sg-empty">News is unavailable. Refresh data to retry.</p> : headlines.length ? <ol>{headlines.slice(0, 10).map((h, i) => <li key={`${h.url}:${i}`}><a href={h.url} target="_blank" rel="noreferrer"><span className="sg-news-meta">{h.source}<span>{age(h.published_at)}</span></span><strong>{h.title}</strong><span className="sg-read">Read story <ArrowUpRight size={12} aria-hidden="true" /></span></a></li>)}</ol> : <p className="sg-empty">No headlines available in this snapshot.</p>}<div className="sg-note"><Sparkles size={16} aria-hidden="true" /><p><strong>Less noise. More context.</strong>News candidates use shared terms, not verified AI matches. Open a market to check its rules and request analysis.</p></div></aside></div>
  </section>;
}

function SignalDetail({ market: m, headline }: { market: Market; headline: Headline | null }) {
  const key = `${m.id}:${headline?.url ?? "none"}`;
  const [judge, setJudge] = useState<Judge | null>(() => analyses.get(key) ?? null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  async function analyze() {
    if (!headline || busy || judge) return;
    setBusy(true); setError(null);
    try {
      const response = await fetch("/api/markets/judge", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ market: { ...m, question: m.question.slice(0, 500), description: m.description?.slice(0, 1500) }, headlines: [{ ...headline, title: headline.title.slice(0, 300) }] }) });
      const body = await response.json();
      if (!response.ok) throw new Error(body.error ?? "unavailable");
      analyses.set(key, body); if (analyses.size > 30) analyses.delete(analyses.keys().next().value!);
      setJudge(body);
    } catch (e) { setError(e instanceof Error && e.message === "daily_cap_reached" ? "Daily analysis limit reached. You can still read the source and rules." : "Analysis unavailable. No result was produced; you can retry."); }
    finally { setBusy(false); }
  }
  return <div className="sg-detail" id={`market-${m.id}`}><div className="sg-detail-grid"><section className="sg-block"><h3>Outcomes</h3><div className="sg-outcomes">{m.outcomes.map(o => <div key={o.name}><span>{o.name}</span><strong>{pct(o.price)}</strong><i style={{ width: bar(o.price) }} /></div>)}</div><dl className="sg-kv"><div><dt>Bid / ask</dt><dd>{pct(m.best_bid)} / {pct(m.best_ask)}</dd></div><div><dt>Liquidity</dt><dd>{money(m.liquidity)}</dd></div><div><dt>Closes</dt><dd>{m.end_date ? new Date(m.end_date).toLocaleDateString() : "Not supplied"}</dd></div></dl><a className="sg-open" href={`https://polymarket.com/market/${m.slug}`} target="_blank" rel="noreferrer">View on Polymarket <ArrowUpRight size={14} aria-hidden="true" /></a></section><section className="sg-block"><h3>The resolution rule</h3><p className="sg-rule">{m.description ?? "No resolution text supplied. Check the market before relying on it."}</p>{m.resolution_source && <p className="sg-source-url">Resolution source: {m.resolution_source}</p>}</section></div><section className="sg-analysis"><div><span className="sg-eyebrow">TypeSafe AI / On demand</span><h3>Does the story change the case?</h3>{headline ? <a href={headline.url} target="_blank" rel="noreferrer">{headline.title} <ArrowUpRight size={13} aria-hidden="true" /></a> : <p>No headline candidate in this snapshot. No AI request is made.</p>}</div>{headline && !judge && <button className="sg-analyze" disabled={busy} onClick={analyze}>{busy ? "Analyzing…" : "Analyze this story"}<Sparkles size={14} aria-hidden="true" /></button>}{judge && <div className="sg-result"><p>{judge.summary}</p><small>{judge.model} · {judge.cached ? "Cached" : "Generated"} · {judge.request_hash.slice(0, 12)} · Model judgment, not a forecast.</small></div>}{error && <p className="sg-analysis-error" role="status">{error}</p>}<small className="sg-analysis-note">Only this button can start a paid evaluation. Reading markets and opening details do not.</small></section><details className="sg-raw"><summary>Market metadata</summary><pre>{JSON.stringify(m, null, 2)}</pre></details></div>;
}
