"use client";

import { useEffect, useMemo, useRef, useState, type FormEvent } from "react";
import {
  ArrowRight, ArrowUpRight, BrainCircuit, Check, Clock3, ExternalLink, Gauge, RefreshCw, Search, ShieldCheck, Sparkles, Star, X,
} from "lucide-react";
import { AttentionAssessmentFeedResponseSchema, type AttentionAssessmentFeedResponse } from "@rarebird/contracts/attention-assessment";
import type { OpenedPrediction } from "@rarebird/api";
import { OPENING_PRICE, MICRO_PER_DOLLAR } from "@/lib/pricing";
import { buildOpeningFeed, searchOpeningCandidates, type OpeningCandidate, type OpeningFeed } from "@/lib/prediction-openings";
import { publicSnapshotUrl } from "@/lib/public-snapshot-url";
import { MarketBoard, venueSnapshot } from "./home-polymarket-feed";
import "./prediction-frontpage.css";

const count = (value: number) => new Intl.NumberFormat("en-US", { notation: "compact", maximumFractionDigits: 1 }).format(value);
const time = (value: string | null | undefined) => !value || !Number.isFinite(Date.parse(value)) ? "time unavailable"
  : new Date(value).toISOString().slice(11, 16) + " UTC";
const usd = `$${(OPENING_PRICE / MICRO_PER_DOLLAR).toFixed(2)}`;
const errorText = (code: string | undefined) => code === "opening_daily_cap_reached" ? "Today's opening allowance is full. The feed stays free and resets at 00:00 UTC."
  : code === "opening_not_found" ? "That opening moved with a newer snapshot. Refresh the feed and choose again."
    : code === "opening_disabled" || code === "opening_gateway_not_configured" ? "The opening engine is not enabled for this deployment yet. The evidence feed remains available."
      : code === "opening_gateway_credit_required" ? "The GPT-6.3 Astra step needs Vercel AI Gateway credit on this deployment. The feed and Jev evidence remain available; add credit and try again."
      : code === "opening_model_busy" ? "Astra is at capacity right now. No opening was used; try again in a moment."
        : "The opening engine could not complete this read. The feed is unchanged; try again.";
const stanceLabel: Record<"constructive" | "cautious" | "watch" | "unclear", string> = {
  constructive: "Constructive lean", cautious: "Cautious read", watch: "Worth watching", unclear: "Insufficient evidence",
};
const directionTone = (value: OpenedPrediction["jev"]["direction"]["value"]) => value === "supports" ? "support" : value === "opposes" ? "oppose" : "unclear";
const pct = (value: number | null | undefined) => value == null || !Number.isFinite(value) ? "—" : `${Math.round(value * 100)}%`;

type WatchedOpening = { id: string; title: string; subject: string; verdict: string; marketValue: string; savedAt: string };
const WATCH_KEY = "rarebird-opening-watchlist-v1";
function storedWatches(): WatchedOpening[] {
  if (typeof window === "undefined") return [];
  try {
    const raw: unknown = JSON.parse(window.localStorage.getItem(WATCH_KEY) ?? "[]");
    if (!Array.isArray(raw)) return [];
    return raw.filter((row): row is WatchedOpening => !!row && typeof row === "object"
      && ["id", "title", "subject", "verdict", "marketValue", "savedAt"].every(key => typeof (row as Record<string, unknown>)[key] === "string"))
      .slice(0, 12);
  } catch { return []; }
}

function LoadingSketch() {
  return <div className="of-skeletons" aria-hidden="true">{[0, 1, 2, 3, 4, 5].map(index => <div className="of-skeleton" key={index}><span /><span /><span /><span /></div>)}</div>;
}

export default function PredictionFrontpage({ variant = "home" }: { variant?: "home" | "app" }) {
  const [revision, setRevision] = useState(0);
  const [sources, setSources] = useState<{ attention: AttentionAssessmentFeedResponse | null; markets: Parameters<typeof venueSnapshot>[0] } | null>(null);
  const [loading, setLoading] = useState(true), [failed, setFailed] = useState(false), [now, setNow] = useState(0);
  const [opening, setOpening] = useState<{ id: string; status: "loading" | "ready" | "error"; result?: OpenedPrediction;
    error?: string; question?: string | null } | null>(null);
  const [question, setQuestion] = useState("");
  const [asked, setAsked] = useState(false);
  const [watchlist, setWatchlist] = useState<WatchedOpening[]>([]);
  const [watchLoaded, setWatchLoaded] = useState(false);
  const resultRef = useRef<HTMLElement>(null);
  const openerRef = useRef<HTMLElement | null>(null);
  const requestRef = useRef(0);
  const timer = useRef<ReturnType<typeof setInterval> | null>(null);
  const Heading = variant === "app" ? "h1" : "h2";

  useEffect(() => {
    const controller = new AbortController();
    let alive = true;
    requestRef.current += 1;
    setLoading(true); setFailed(false); setOpening(null);
    const get = (url: string) => fetch(url, { signal: controller.signal, credentials: "omit", headers: { Accept: "application/json" } });
    void Promise.allSettled([
      get("/api/markets?include=hyperliquid").then(async response => { if (!response.ok) throw new Error("markets"); return response.json(); }),
      get(publicSnapshotUrl("/api", "/v2/attention?limit=50")).then(async response => { if (!response.ok) throw new Error("attention"); return response.json(); }),
    ]).then(([marketResult, attentionResult]) => {
      if (!alive) return;
      let attention: AttentionAssessmentFeedResponse | null = null;
      if (attentionResult.status === "fulfilled") {
        const parsed = AttentionAssessmentFeedResponseSchema.safeParse(attentionResult.value);
        if (parsed.success) attention = parsed.data;
      }
      const markets = marketResult.status === "fulfilled" ? marketResult.value : null;
      setSources({ attention, markets }); setNow(Date.now()); setLoading(false);
      setFailed(!attention && !markets);
    }).catch(() => { if (alive) { setLoading(false); setFailed(true); } });
    return () => { alive = false; controller.abort(); };
  }, [revision]);
  useEffect(() => {
    timer.current = setInterval(() => setNow(Date.now()), 60_000);
    return () => { if (timer.current) clearInterval(timer.current); };
  }, []);
  useEffect(() => { setWatchlist(storedWatches()); setWatchLoaded(true); }, []);
  useEffect(() => {
    if (!watchLoaded) return;
    try { window.localStorage.setItem(WATCH_KEY, JSON.stringify(watchlist)); } catch { /* Private browsing must not block the feed. */ }
  }, [watchlist, watchLoaded]);
  const isOpening = !!opening;
  useEffect(() => {
    if (!isOpening) return;
    const previousOverflow = document.body.style.overflow, previousFocus = openerRef.current;
    document.body.style.overflow = "hidden";
    const focusTimer = window.setTimeout(() => resultRef.current?.focus({ preventScroll: true }), 0);
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") { event.preventDefault(); setOpening(null); return; }
      if (event.key !== "Tab" || !resultRef.current) return;
      const items = [...resultRef.current.querySelectorAll<HTMLElement>(
        'a[href], button:not([disabled]), summary, [tabindex]:not([tabindex="-1"])',
      )].filter(item => item.getClientRects().length > 0);
      if (!items.length) { event.preventDefault(); resultRef.current.focus(); return; }
      const first = items[0]!, last = items[items.length - 1]!, active = document.activeElement;
      if (event.shiftKey && (active === first || active === resultRef.current)) { event.preventDefault(); last.focus(); }
      else if (!event.shiftKey && active === last) { event.preventDefault(); first.focus(); }
    };
    document.addEventListener("keydown", onKey);
    return () => {
      window.clearTimeout(focusTimer); document.removeEventListener("keydown", onKey);
      document.body.style.overflow = previousOverflow;
      if (previousFocus?.isConnected) previousFocus.focus({ preventScroll: true });
    };
  }, [isOpening]);

  const feed: OpeningFeed | null = useMemo(() => sources && now ? buildOpeningFeed(sources.attention, sources.markets, now) : null, [sources, now]);
  const board = useMemo(() => variant === "app" && sources ? venueSnapshot(sources.markets) : null, [sources, variant]);
  const candidates = feed?.candidates ?? [];
  const allCandidates = feed?.allCandidates ?? candidates;
  const matches = useMemo(() => searchOpeningCandidates(allCandidates, question, 5), [allCandidates, question]);
  const graphAvailable = feed?.attentionAvailable || feed?.hyperliquidAvailable;
  const refresh = () => { setRevision(value => value + 1); };

  async function open(candidate: OpeningCandidate, askedQuestion: string | null = null) {
    if (opening?.id === candidate.id && opening.result) {
      resultRef.current?.focus({ preventScroll: true });
      return;
    }
    if (!opening) openerRef.current = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    const request = ++requestRef.current;
    setOpening({ id: candidate.id, status: "loading", question: askedQuestion });
    try {
      const response = await fetch("/api/predictions/open", { method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ id: candidate.id }) });
      const body = await response.json().catch(() => ({})) as { error?: string } & Partial<OpenedPrediction>;
      if (requestRef.current !== request) return;
      const validFallback = body.synthesis === "jev_only" && !!body.jev_only_brief;
      if (!response.ok || !body.jev || (!body.astra && !validFallback)) setOpening({ id: candidate.id, status: "error", error: errorText(body.error), question: askedQuestion });
      else setOpening({ id: candidate.id, status: "ready", result: body as OpenedPrediction, question: askedQuestion });
    } catch { if (requestRef.current === request) setOpening({ id: candidate.id, status: "error", error: errorText(undefined), question: askedQuestion }); }
  }
  function close() { requestRef.current += 1; setOpening(null); }
  function ask(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const text = question.trim().slice(0, 240);
    if (!text) return;
    setAsked(true);
    if (matches.length === 1) void open(matches[0]!, text);
  }
  const watched = !!opening && watchlist.some(row => row.id === opening.id);
  function toggleWatch() {
    if (!opening || !selected) return;
    setWatchlist(rows => rows.some(row => row.id === opening.id) ? rows.filter(row => row.id !== opening.id)
      : [...rows, { id: opening.id, title: selected.title, subject: selected.subject, verdict: selected.guidance.verdict,
        marketValue: selected.marketValue, savedAt: new Date().toISOString() }].slice(-12));
  }

  const selected = opening ? allCandidates.find(row => row.id === opening.id) ?? null : null;
  const result = opening?.status === "ready" ? opening.result : undefined;
  const reading = result?.astra ?? result?.jev_only_brief ?? null;
  const feedState = loading ? "loading" : failed ? "error" : candidates.length ? "ready" : "empty";
  const sourceNote = feed && (feed.attentionAvailable || feed.hyperliquidAvailable) && !feed.marketsAvailable
    ? "Prediction-market quotes are temporarily unavailable; received market evidence remains below."
    : feed && feed.attentionAvailable && !feed.hyperliquidAvailable ? "Hyperliquid is unavailable in this snapshot; the rest of the feed is live." : null;

  return <><section className={`of-front ${variant === "app" ? "of-front-app" : ""}`} id="openings" aria-labelledby="openings-title" data-state={feedState} aria-busy={loading}>
    <div className="of-shell">
    <header className="of-intro">
      <div className="of-intro-copy">
        <div className="of-kicker"><span /> The prediction engine · one live feed</div>
        <Heading id="openings-title" className="of-title">What deserves <span>an opening?</span></Heading>
        <p className="of-lede">Stocks, crypto, Polymarket and Hyperliquid in one reading order. <strong>Jev by TypeSafe AI</strong> judges the evidence. <strong>GPT-6.3 Astra</strong> turns it into a clear, falsifiable brief.</p>
        <div className="of-pipeline" aria-label="How a Rarebird opening works">
          <div className="of-pipeline-step"><span className="of-step-no">01</span><span className="of-step-icon"><Gauge size={16} aria-hidden="true" /></span><span><small>EVIDENCE</small><strong>Jev 1.16</strong><em>TypeSafe AI · typed judgment</em></span></div>
          <ArrowRight className="of-pipeline-arrow" size={18} aria-hidden="true" />
          <div className="of-pipeline-step"><span className="of-step-no">02</span><span className="of-step-icon"><BrainCircuit size={16} aria-hidden="true" /></span><span><small>SYNTHESIS</small><strong>GPT-6.3 Astra</strong><em>one falsifiable read</em></span></div>
          <div className="of-price-chip"><small>ONE OPENING</small><strong>{usd}</strong><span>free early access</span></div>
        </div>
        <form className="of-ask" role="search" onSubmit={ask}>
          <label htmlFor="of-question">Ask your own question</label>
          <div className="of-ask-field">
            <Search size={17} aria-hidden="true" />
            <input id="of-question" type="text" value={question} maxLength={240} autoComplete="off"
              placeholder="e.g. Ethereum, HYPE, or will ETH dip to $1,300?" aria-describedby="of-ask-hint"
              onChange={event => { setQuestion(event.target.value); setAsked(false); }} />
            <button type="submit" disabled={!question.trim() || loading}>Find &amp; open <ArrowUpRight size={15} aria-hidden="true" /></button>
          </div>
          <p id="of-ask-hint">Type a ticker, market question or keyword — or paste a market link. Rarebird matches only the live saved snapshot.</p>
        </form>
        {variant === "app" && <a className="of-compare" href="#signals">Compare Polymarket &amp; Hyperliquid <ArrowRight size={16} aria-hidden="true" /></a>}
      </div>
      <div className="of-intro-aside" aria-hidden="true">
        <span className="of-orbit orbit-one" /><span className="of-orbit orbit-two" /><span className="of-orbit orbit-three" />
        <span className="of-orbit-core"><Sparkles size={21} /></span>
        <span className="of-orbit-label label-top">PRICE</span><span className="of-orbit-label label-right">EVIDENCE</span><span className="of-orbit-label label-left">JUDGMENT</span>
      </div>
    </header>

    <div className="of-statusbar">
      <span role="status" className="of-status"><i aria-hidden="true" />{loading ? "Reading all four markets…" : failed ? "Live sources unavailable" : !candidates.length ? "No current openings" : `${candidates.length} openings · ${count(feed?.totalAvailable ?? candidates.length)} live signals in one reading order`}</span>
      <span className="of-status-meta">{feed ? `${time(feed.generatedAt)} snapshot · ranked by evidence quality, then saved signal priority — not by probability.` : "One snapshot · no new model calls while reading."}</span>
      <button className="of-refresh" type="button" aria-label="Refresh prediction feed" disabled={loading} onClick={refresh}><RefreshCw size={13} aria-hidden="true" />Refresh</button>
    </div>

    {asked && <div className="of-ask-results" aria-live="polite">
      <div className="of-ask-results-head"><span>YOUR QUESTION</span><strong>{question.trim().slice(0, 240)}</strong></div>
      {matches.length ? <>
        <p>{matches.length} matching opening{matches.length === 1 ? "" : "s"} in this snapshot. Choose the one you meant.</p>
        <div className="of-ask-matches">{matches.map(match => <button key={match.id} type="button" onClick={() => void open(match, question.trim())}>
          <span>{match.categoryLabel} · {match.subject}</span><strong>{match.title}</strong><small>{match.guidance.verdict} · {match.marketValue}</small>
        </button>)}</div>
      </> : <p>No current opening matches “{question.trim().slice(0, 100)}”. Rarebird answers only from the saved markets and accepted reporting in this snapshot. Try a ticker such as ETH, HYPE or AAPL, or the exact market question.</p>}
    </div>}

    {watchlist.length > 0 && <div className="of-watching" aria-label="Watched openings">
      <span className="of-watching-label"><Star size={12} aria-hidden="true" /> Watching · {watchlist.length} saved</span>
      <div className="of-watching-list">{watchlist.map(item => {
        const current = allCandidates.find(candidate => candidate.id === item.id);
        if (!current) return <span className="of-watch-gone" key={item.id}>{item.subject} · not in this snapshot</span>;
        const changed = current.guidance.verdict !== item.verdict || current.marketValue !== item.marketValue;
        return <button type="button" key={item.id} data-changed={changed || undefined} aria-label={`Open watched prediction ${item.subject}: ${current.title}`}
          onClick={() => void open(current, `Watching: ${item.title}`)}>
          <strong>{item.subject}</strong><span>{changed ? `${item.verdict} → ${current.guidance.verdict}` : current.guidance.verdict}</span>
          <small>{changed ? `${item.marketValue} → ${current.marketValue}` : current.marketValue}</small>
        </button>;
      })}</div>
      <button className="of-watching-clear" type="button" onClick={() => setWatchlist([])}>Clear</button>
    </div>}

    {sourceNote && !loading && <p className="of-source-note">{sourceNote}</p>}
    {loading && !feed ? <LoadingSketch /> : failed ? <div className="of-empty" role="status">
      <strong>The opening feed is temporarily unavailable.</strong>
      <p>We could not read the live sources. No substitute prices or findings are shown. Refresh to try again.</p>
      <button type="button" className="of-empty-action" onClick={refresh}>Refresh the feed</button>
    </div> : !candidates.length ? <div className="of-empty" role="status">
      <strong>{sources ? "This snapshot has no fresh opening." : "Reading the live feed…"}</strong>
      <p>{sources ? "The saved evidence may have expired or coverage is partial. That is not a claim that nothing is happening. Refresh for the next snapshot." : "The feed is loading current market data and saved evidence."}</p>
      <button type="button" className="of-empty-action" onClick={refresh}>Refresh the feed</button>
    </div> : <>
      {opening && <div className="of-opening-layer" onMouseDown={event => { if (event.target === event.currentTarget) close(); }}>
      <section ref={resultRef} tabIndex={-1} role="dialog" aria-modal="true" aria-labelledby="opening-title" className="of-opening" aria-live="polite">
        <header className="of-opening-head">
          <div><span className="of-opening-kicker"><Sparkles size={13} aria-hidden="true" />{result
            ? result.synthesis === "astra" ? "Opened prediction · Jev → GPT-6.3 Astra" : "Opened prediction · Jev-only read"
            : "Opening in progress"}</span>
            <h3 id="opening-title">{result?.candidate.title ?? selected?.title ?? "Your opening"}</h3>
            {result && reading && <p>{result.candidate.subject} · {result.candidate.marketValue} · {stanceLabel[reading.stance]}</p>}
            {opening.question && <p className="of-asked"><span>You asked</span>{opening.question}</p>}</div>
          <div className="of-opening-head-actions">
            {result && selected && <button type="button" className="of-watch-toggle" aria-pressed={watched} onClick={toggleWatch}>
              <Star size={13} aria-hidden="true" fill={watched ? "currentColor" : "none"} />{watched ? "Watching" : "Watch this"}
            </button>}
            <button type="button" className="of-icon-button" aria-label="Close opened prediction" onClick={close}><X size={18} aria-hidden="true" /></button>
          </div>
        </header>
        {opening.status === "loading" && <div className="of-opening-wait" role="status"><span className="of-thinking-dot" /><div><strong>The engine is opening this.</strong><p>Jev is grading the evidence, then Astra is writing one grounded read when Gateway credit is available. This usually takes a few seconds.</p></div></div>}
        {opening.status === "error" && <div className="of-opening-error" role="alert"><strong>No opening returned.</strong><p>{opening.error}</p><button type="button" className="of-empty-action" onClick={() => selected && open(selected, opening.question ?? null)}>Try this opening again</button></div>}
        {result && reading && <>
          <div className="of-opening-lead" data-stance={reading.stance}>
            <p className="of-stance">{stanceLabel[reading.stance]} <span>· {result.synthesis === "astra" ? `${result.models.jev} → ${result.models.astra}` : `${result.models.jev} · Jev-only opening`}</span></p>
            <h4>{reading.headline}</h4>
            <p className="of-thesis">{reading.thesis}</p>
          </div>
          {result.synthesis === "jev_only" && <div className="of-fallback-note" role="status"><strong>GPT-6.3 Astra is unavailable.</strong> This is a deterministic Jev-only opening, not Astra-written analysis. Once Vercel AI Gateway has a positive credit balance, the same button produces the full two-model brief.</div>}
          <div className="of-opening-grid">
            <article><h5><span>Market</span><small>{result.candidate.marketCaption}</small></h5><strong className="of-opening-value">{result.candidate.marketValue}</strong>{result.candidate.change && <span className="of-opening-change">{result.candidate.change} recently</span>}<p>{reading.market_read}</p></article>
            <article><h5><span>Jev&rsquo;s typed read</span><small>{result.models.jev} · TypeSafe AI</small></h5><div className={`of-jev-verdict ${directionTone(result.jev.direction.value)}`}><span>{result.jev.direction.label}</span><strong>{result.jev.strength.label}</strong></div><p>{reading.jev_read}</p><small className="of-jev-note">Semantic evidence judgment — not event odds.</small></article>
            <article><h5><span>What would change it</span><small>falsification</small></h5><p>{reading.wrong_if}</p></article>
            <article className="of-watch"><h5><span>Watch next</span><small>{result.synthesis === "astra" ? `${reading.confidence} writer confidence · not calibrated` : "deterministic Jev-only read"}</small></h5><ol>{reading.watch.map(item => <li key={item}><Check size={13} aria-hidden="true" />{item}</li>)}</ol></article>
          </div>
          <footer className="of-opening-foot">
            <div className="of-model-pills"><span><i className="of-model-dot" /> Jev · {result.models.jev}</span>{result.synthesis === "astra"
              ? <span><i className="of-model-dot" /> GPT-6.3 Astra · via Vercel AI Gateway</span>
              : <span className="of-model-unavailable">GPT-6.3 Astra · unavailable, Jev-only fallback</span>}<span><Clock3 size={12} aria-hidden="true" /> {time(result.generated_at)}</span><span><ShieldCheck size={12} aria-hidden="true" /> Opening {result.quota.used} / {result.quota.limit} today</span></div>
            <details className="of-receipts"><summary>Receipts, typed probabilities &amp; source line</summary>
              <div className="of-receipt-grid">
                <div><small>Jev evidence direction</small><strong>{result.jev.direction.label} · {pct(result.jev.direction.probabilities[result.jev.direction.value])}</strong><span>Supports {pct(result.jev.direction.probabilities.supports)} · Opposes {pct(result.jev.direction.probabilities.opposes)} · Unclear {pct(result.jev.direction.probabilities.unclear)}</span></div>
                <div><small>Jev strength &amp; fit</small><strong>{result.jev.strength.label} · fit {pct(result.jev.candidateFit)}</strong><span>Possible surprise in the snapshot {pct(result.jev.possibleSurprise)}. These are evidence judgments, not event probabilities.</span></div>
                <div><small>Tokens &amp; receipts</small><code>Jev {result.usage.jev_input_tokens} in / {result.usage.jev_output_tokens} out · Astra {result.usage.astra_input_tokens ?? "not called"} in / {result.usage.astra_output_tokens ?? "not called"} out</code><span>Jev hash {result.receipts.jev_request_hash.slice(0, 20)}… · Astra {result.receipts.astra_response_id ?? "not called · Gateway credit required"}</span></div>
              </div>
              <p className="of-origin">Opened from a {time(result.candidate.observedAt)} observation. This is research analysis built from the named snapshot and typed judgments; it is not a personalized recommendation, a guarantee, a calibrated outcome probability or an instruction to trade.</p>
              <ul className="of-source-list">{result.evidence.map(row => <li key={row.report_id}><a href={row.url} target="_blank" rel="noopener noreferrer">{row.title} <ExternalLink size={11} aria-hidden="true" /></a><span>{row.source} · {time(row.published_at)}</span></li>)}</ul>
            </details>
            <p className="of-disclaimer">Research guidance only · not investment advice · no trading or execution. Market prices are crowd quotes, not Rarebird forecasts.</p>
          </footer>
        </>}
      </section>
      </div>}
      <ol className="of-grid" aria-label="One prediction feed across stocks, crypto, Polymarket and Hyperliquid">
        {candidates.map((candidate, index) => <li key={candidate.id} className={candidate.id === opening?.id ? "is-selected" : undefined}>
          <article className={`of-card ${index === 0 ? "of-card-lead" : ""}`} data-tone={candidate.guidance.tone} data-kind={candidate.kind}>
            <header className="of-card-top"><span className="of-kind">{candidate.categoryLabel}</span><span className="of-rank">{String(index + 1).padStart(2, "0")}</span></header>
            <div className="of-subject"><span>{candidate.subject}</span><small>{candidate.subjectName}</small></div>
            <h3><a href={candidate.href}>{candidate.title}</a></h3>
            <p className="of-read">{candidate.guidance.headline}</p>
            {index === 0 && <p className="of-why">{candidate.guidance.why}</p>}
            <div className="of-metrics"><div><small>MARKET</small><strong>{candidate.marketValue}</strong><span>{candidate.marketCaption}</span></div><div><small>SIGNAL</small><strong>{candidate.guidance.verdict}</strong><span>{candidate.guidance.qualityLabel} · {candidate.guidance.evidenceNote}</span></div></div>
            <footer className="of-card-foot"><span className="of-card-risk">{index === 0 ? candidate.guidance.nextCheck : `Next: ${candidate.guidance.nextCheck}`}</span>
              <button type="button" className="of-open-button" aria-expanded={opening?.id === candidate.id} aria-label={`Open prediction for ${candidate.subject}: ${candidate.title}`} onClick={() => void open(candidate)} disabled={opening?.id === candidate.id && opening.status === "loading"}>
                {opening?.id === candidate.id && opening.status === "loading" ? "Opening…" : opening?.id === candidate.id && opening.result ? "Show opening" : "Open prediction"}<ArrowUpRight size={15} aria-hidden="true" />
              </button>
            </footer>
          </article>
        </li>)}
      </ol>
      <p className="of-footnote">Every feed card is a saved snapshot. Opening is the only action that asks Jev &amp; Astra for a fresh read. One opening is planned at {usd}; openings are free during early access and bounded by a daily allowance.</p>
    </>}
    </div>
  </section>
  {variant === "app" && <MarketBoard workspace snapshot={board} loading={loading} onRefresh={refresh} />}
  </>;
}
