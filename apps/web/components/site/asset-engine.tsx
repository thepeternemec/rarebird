"use client";

import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { ArrowDown, ArrowUpRight, Download, RefreshCw, ShieldCheck } from "lucide-react";
import { DEFAULT_ASSET_THRESHOLDS, routeAssetHeadline, type AssetEngineResponse, type AssetJudgment, type AssetRoute, type AssetThresholds } from "@rarebird/contracts";
import CatalogSearch from "./catalog-search";
import type { LookupAsset } from "./landing-lookup-data";
import "./asset-engine.css";

const endpoint = "/api/v2/asset-engine";
const percent = (value: number) => `${(value * 100).toFixed(1)}%`;
const stamp = (value: string | null) => value && Number.isFinite(Date.parse(value)) ? new Date(value).toLocaleString() : "Unavailable";
const names = { accepted: "Accepted", review: "Review", excluded: "Excluded" };
async function readResponse(response: Response, beatId: string): Promise<AssetEngineResponse> {
  const value = await response.json();
  if (!response.ok) throw new Error(typeof value.error?.message === "string" ? value.error.message : "The engine is unavailable. Try again shortly.");
  if (value.version !== "typesafe-asset-v1" || value.asset?.beat_id !== beatId || !Array.isArray(value.headlines) || !Array.isArray(value.judgments))
    throw new Error("The engine returned an unexpected asset response. No result was applied.");
  if (value.judgments.some((item: AssetJudgment) => ![item.identity_probability, item.relevance_probability].every(probability => Number.isFinite(probability) && probability >= 0 && probability <= 1)))
    throw new Error("The engine returned an invalid probability. No result was applied.");
  return value;
}

export default function AssetEngine({ initialAsset, starters, invalidSelection }: { initialAsset: LookupAsset; starters: LookupAsset[]; invalidSelection: boolean }) {
  const [asset, setAsset] = useState(initialAsset);
  const [selectionInvalid, setSelectionInvalid] = useState(invalidSelection);
  const [snapshot, setSnapshot] = useState<AssetEngineResponse | null>(null);
  const [runs, setRuns] = useState<AssetEngineResponse[]>([]);
  const [thresholds, setThresholds] = useState<AssetThresholds>({ ...DEFAULT_ASSET_THRESHOLDS });
  const [phase, setPhase] = useState<"loading" | "ready" | "evaluating" | "error">("loading");
  const [error, setError] = useState("");
  const [configured, setConfigured] = useState<boolean | null>(null);
  const [filter, setFilter] = useState<"all" | AssetRoute>("all");
  const [refresh, setRefresh] = useState(0);
  const request = useRef<AbortController | null>(null);

  useEffect(() => {
    const controller = new AbortController();
    void fetch(endpoint, { signal: controller.signal, cache: "no-store" }).then(response => response.ok ? response.json() : null)
      .then(value => { if (!controller.signal.aborted && value) setConfigured(value.configured === true); }).catch(() => {});
    return () => controller.abort();
  }, []);
  useEffect(() => {
    request.current?.abort();
    const controller = new AbortController(); request.current = controller;
    setSnapshot(null); setRuns([]); setPhase("loading"); setError(""); setFilter("all");
    const timeout = window.setTimeout(() => controller.abort(), 50_000);
    void fetch(`${endpoint}/feed?${new URLSearchParams({ beat_id: asset.beat_id })}`, { signal: controller.signal, cache: "no-store" })
      .then(response => readResponse(response, asset.beat_id))
      .then(value => { if (!controller.signal.aborted) { setSnapshot(value); setPhase("ready"); } })
      .catch(cause => { if (request.current === controller) { setError(controller.signal.aborted ? "Loading the feed timed out. Try refreshing." : cause instanceof Error ? cause.message : "The feed could not be loaded."); setPhase("error"); } })
      .finally(() => window.clearTimeout(timeout));
    return () => { controller.abort(); request.current?.abort(); request.current = null; window.clearTimeout(timeout); };
  }, [asset.beat_id, refresh]);

  function choose(next: LookupAsset) {
    request.current?.abort(); request.current = null;
    setSnapshot(null); setRuns([]); setSelectionInvalid(false); setAsset(next); setRefresh(value => value + 1);
    window.history.replaceState(window.history.state, "", `/app/engine?${new URLSearchParams({ beat: next.beat_id })}`);
  }
  async function evaluate(beforeId?: string) {
    if (phase === "evaluating") return;
    request.current?.abort();
    const controller = new AbortController(); request.current = controller;
    const timeout = window.setTimeout(() => controller.abort(), 50_000);
    setPhase("evaluating"); setError("");
    try {
      const response = await fetch(endpoint, { method: "POST", headers: { "Content-Type": "application/json" }, signal: controller.signal,
        body: JSON.stringify({ beat_id: asset.beat_id, thresholds, ...(beforeId ? { before_id: beforeId } : {}) }) });
      const value = await readResponse(response, asset.beat_id);
      if (request.current !== controller || controller.signal.aborted) return;
      setSnapshot(value); setRuns(previous => beforeId ? [...previous, value] : [value]); setPhase("ready");
    } catch (cause) {
      if (request.current === controller) { setError(controller.signal.aborted ? "The evaluation timed out. Existing results are retained; try again shortly." : cause instanceof Error ? cause.message : "Evaluation failed."); setPhase("error"); }
    } finally { window.clearTimeout(timeout); }
  }
  function threshold(key: keyof AssetThresholds, value: number) {
    if (!Number.isFinite(value)) return;
    setThresholds(previous => { const next = { ...previous, [key]: value }; next.review = Math.min(next.review, next.identity, next.relevance); return next; });
  }
  const byId = new Map<string, AssetJudgment>();
  runs.forEach(run => run.judgments.forEach(item => byId.set(item.id, { ...item, route: routeAssetHeadline(item.identity_probability, item.relevance_probability, thresholds) })));
  const judgments = [...byId.values()];
  const counts = { accepted: 0, review: 0, excluded: 0 }; judgments.forEach(item => counts[item.route]++);
  const shown = judgments.filter(item => filter === "all" || item.route === filter);
  const busy = phase === "loading" || phase === "evaluating";
  const ready = !selectionInvalid && snapshot?.feed.status === "fresh" && snapshot.headlines.length > 0 && configured !== false;
  function download() {
    const blob = new Blob([JSON.stringify({ version: "typesafe-asset-v1", asset, routing_preview: { thresholds, judgments }, runs }, null, 2)], { type: "application/json" });
    const url = URL.createObjectURL(blob); const link = document.createElement("a"); link.href = url; link.download = `rarebird-${asset.ticker.toLowerCase()}-identity.json`; link.click(); window.setTimeout(() => URL.revokeObjectURL(url), 1000);
  }

  return <div className="ae">
    <header className="ae-heading"><span className="ae-kicker">TypeSafe asset engine · Manual diagnostics</span><h1>Give every headline an identity.</h1><p>Inspect raw feeds and explicitly evaluate a bounded batch. This manual workbench is separate from the <Link href="/app">persisted event flow</Link>. Sources stay in view; you control the review thresholds.</p></header>
    {selectionInvalid && <p className="ae-notice" role="status">That asset ID is not in the catalog. Apple is shown below; choose the asset you intended before evaluating.</p>}
    <section className="ae-select" aria-label="Choose an asset"><CatalogSearch id="asset-engine-search" onSelect={choose} /><div className="ae-starters">{starters.map(item => <button key={item.beat_id} type="button" aria-label={`${item.label} ${item.ticker}`} aria-pressed={asset.beat_id === item.beat_id} onClick={() => choose(item)}>{item.label}<span>{item.ticker}</span></button>)}</div></section>
    <section className="ae-identity" aria-label="Selected asset"><div><span className="ae-kicker">Canonical catalog identity</span><h2>{asset.label} <span>{asset.ticker}</span></h2><p>{asset.asset === "crypto" ? "Cryptocurrency" : "Company equity"} · <code>{asset.beat_id}</code></p></div><Link href={`/app/${asset.asset === "crypto" ? "crypto" : "stocks"}?beat=${asset.beat_id}`}>Open market workspace<ArrowUpRight size={16} aria-hidden="true" /></Link></section>
    <div className="ae-layout">
      <aside className="ae-policy" aria-label="Decision thresholds"><span className="ae-kicker"><ShieldCheck size={14} aria-hidden="true" /> Your routing policy</span><h2>Judgments from Jev.<br />Decisions in code.</h2>
        {([['identity', 'Accept identity at'], ['relevance', 'Accept relevance at'], ['review', 'Review floor']] as const).map(([key, label]) => <label key={key} className="ae-threshold"><span>{label}<output>{percent(thresholds[key])}</output></span><input type="range" min={key === "review" ? 0 : 0.5} max={key === "review" ? Math.min(thresholds.identity, thresholds.relevance) : 1} step={0.01} value={thresholds[key]} onChange={event => threshold(key, Number(event.target.value))} aria-label={label} /></label>)}
        <p>Accept when both probabilities meet their acceptance thresholds. Review when both meet the review floor. Otherwise exclude.</p><p>Changing these thresholds reroutes existing results locally. It makes no new model request.</p><p className="ae-small">These are semantic judgments, not price forecasts or verified facts. Thresholds have not been calibrated against labeled Rarebird outcomes.</p>
        <a href="/docs/connect#asset-engine">API and evidence limits<ArrowUpRight size={14} aria-hidden="true" /></a>
      </aside>
      <section className="ae-evidence" aria-labelledby="ae-evidence-title">
        <div className="ae-evidence-heading"><div><span className="ae-kicker">Raw collected feed · Latest 24 hours</span><h2 id="ae-evidence-title">{asset.ticker} headline evidence</h2></div><button className="ae-secondary" type="button" disabled={busy} onClick={() => setRefresh(value => value + 1)}><RefreshCw size={14} aria-hidden="true" />Refresh feed</button></div>
        <div className="ae-coverage"><span>Feed <strong>{snapshot?.feed.status ?? (phase === "error" ? "unavailable" : "loading")}</strong><small>Collected {stamp(snapshot?.feed.last_success_at ?? null)}</small></span><span>Market connection <strong>{snapshot?.market.provider ? `${snapshot.market.provider} · ${snapshot.market.instrument}` : snapshot?.market.status ?? "checking"}</strong><small>{snapshot?.market.price_usd != null ? `$${snapshot.market.price_usd.toLocaleString()} · ${snapshot.market.status} · ${stamp(snapshot.market.observed_at)}` : "A current identified quote may be unavailable; semantic checks can still run."}</small></span></div>
        {configured === false && <p className="ae-notice" role="status">TypeSafe evaluation is not configured for this deployment. The collected feed remains available.</p>}
        {error && <p className="ae-notice ae-error" role="alert">{error}</p>}
        {snapshot?.message && <p className="ae-notice" role="status">{snapshot.message}</p>}
        <div className="ae-actions"><button className="ae-primary" type="button" disabled={busy || !ready} onClick={() => evaluate()}>{phase === "evaluating" ? "Evaluating with TypeSafe…" : `Evaluate latest ${snapshot?.headlines.length ?? 24} headlines`}</button>{judgments.length > 0 && <button className="ae-secondary" type="button" onClick={download}><Download size={14} aria-hidden="true" />Export judgments</button>}</div>
        <p className="ae-small">Evaluation runs only after you press the button and uses the operator’s TypeSafe credits. Nothing is assigned to a ticker or acted on automatically.</p>
        <div className="ae-results-status" aria-live="polite">{phase === "loading" ? "Loading source headlines…" : phase === "evaluating" ? "Requesting identity and relevance probabilities…" : judgments.length ? `${judgments.length} evaluated · ${counts.accepted} accepted · ${counts.review} for review · ${counts.excluded} excluded` : `${snapshot?.headlines.length ?? 0} headlines · Not evaluated`}</div>
        {judgments.length > 0 && <div className="ae-filters" aria-label="Filter headline decisions">{(['all', 'accepted', 'review', 'excluded'] as const).map(value => <button type="button" key={value} aria-pressed={filter === value} onClick={() => setFilter(value)}>{value === 'all' ? 'All' : names[value]} <span>{value === 'all' ? judgments.length : counts[value]}</span></button>)}</div>}
        <div className="ae-headlines">{(judgments.length ? shown : snapshot?.headlines ?? []).map(item => {
          const judgment = 'identity_probability' in item ? item as AssetJudgment : null;
          return <article className="ae-headline" key={item.id}><div className="ae-report-meta"><span>{item.source}</span><time dateTime={item.published_at}>{stamp(item.published_at)}</time><span className="ae-route" data-route={judgment?.route ?? 'unscored'}>{judgment ? names[judgment.route] : 'Not evaluated'}</span></div><h3><a href={item.url} target="_blank" rel="noopener noreferrer">{item.title}<ArrowUpRight size={14} aria-hidden="true" /></a></h3>{judgment && <dl className="ae-probabilities"><div><dt>Asset identity</dt><dd>{percent(judgment.identity_probability)}</dd></div><div><dt>Market relevance</dt><dd>{percent(judgment.relevance_probability)}</dd></div></dl>}<p className="ae-small">Feed record {item.id} · First collected {stamp(item.first_indexed_at)}</p></article>;
        })}</div>
        {judgments.length > 0 && !shown.length && <p className="ae-notice">No headlines are in this routing group at the current thresholds.</p>}
        {runs.length > 0 && snapshot?.feed.next_before_id && <button className="ae-secondary ae-more" type="button" disabled={busy} onClick={() => evaluate(snapshot.feed.next_before_id!)}>Evaluate next page<ArrowDown size={14} aria-hidden="true" /></button>}
        {runs.length > 0 && <details className="ae-audit"><summary>Model run and evidence limits</summary>{runs.map((run, index) => <div key={`${run.request_hash}-${index}`}><strong>Batch {index + 1} · {run.model ?? run.status}</strong><p>Snapshot {stamp(run.generated_at)} · {run.usage?.input_tokens ?? 0} input tokens · {run.cached ? 'cached evaluation' : 'new evaluation'}</p><p>Request ID: <code>{run.request_id ?? 'not supplied'}</code></p><p>Evidence/request hash: <code>{run.request_hash ?? 'no evaluation'}</code></p></div>)}<ul>{snapshot?.limitations.map(text => <li key={text}>{text}</li>)}</ul></details>}
      </section>
    </div>
  </div>;
}
