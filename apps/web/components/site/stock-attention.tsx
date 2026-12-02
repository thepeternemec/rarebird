"use client";

import Link from "next/link";
import { useEffect, useId, useState } from "react";
import { StockAttentionResponseSchema, type StockAttentionEvidence, type StockAttentionResponse } from "@rarebird/contracts";
import { workspaceAssetHref } from "@/lib/workspace-links";
import { API_BASE } from "./content";
import { sourceHref } from "./event-flow-data";
import "./stock-attention.css";

type AttentionState = "loading" | "unavailable" | "stale" | "empty" | "partial" | "ready";
/** A failed read or expired snapshot must never leave old leaders presented as current. */
export function stockAttentionView(data: StockAttentionResponse | null, failed: boolean, loading: boolean, now: number): { state: AttentionState; ranking: StockAttentionResponse["ranking"] } {
  const hidden = (state: AttentionState) => ({ state, ranking: [] });
  if (failed) return hidden("unavailable");
  if (loading) return hidden("loading");
  if (!data || data.status === "unavailable") return hidden("unavailable");
  if (!Number.isFinite(now) || !Number.isFinite(Date.parse(data.valid_until)) || Date.parse(data.valid_until) <= now) return hidden("stale");
  const c = data.coverage;
  const partial = data.status === "partial" || !c.worker_fresh || c.truncated || c.grouping_truncated || c.pending_comparisons > 0 || c.failed_comparisons > 0 || c.pending_mappings > 0 || c.feed_rows_ahead_of_cursor > 0 || c.failed_mappings > 0 || c.incomplete_mappings > 0;
  if (data.status === "empty" || !data.ranking.length) return hidden(partial ? "partial" : "empty");
  return { state: partial ? "partial" : "ready", ranking: data.ranking };
}

const time = (value: string) => new Date(value).toLocaleString(undefined, { month: "short", day: "numeric", hour: "2-digit", minute: "2-digit", timeZoneName: "short" });
const unit = (value: number) => value.toFixed(3);
function Evidence({ evidence, strongest = false }: { evidence: StockAttentionEvidence; strongest?: boolean }) {
  const href = sourceHref(evidence.url);
  return <div className="sa-evidence">
    <span className="sa-caption">{strongest ? "Strongest evidence" : "Contributing evidence"} · {evidence.cluster_reports} cluster reports</span>
    {href ? <a className="sa-headline" href={href} target="_blank" rel="noopener noreferrer">{evidence.title}</a> : <span className="sa-headline">{evidence.title}</span>}
    <p className="sa-source">{evidence.source} · <time dateTime={evidence.published_at}>{time(evidence.published_at)}</time></p>
    <dl className="sa-factors" aria-label="Evidence factor breakdown">
      <div><dt title="Identity">I</dt><dd>{unit(evidence.identity)}</dd></div><div><dt title="Relevance">R</dt><dd>{unit(evidence.relevance)}</dd></div><div><dt title="Novelty">N</dt><dd>{unit(evidence.novelty)}</dd></div><div><dt title="Materiality">M</dt><dd>{unit(evidence.materiality)}</dd></div>
      <div><dt>Product q</dt><dd>{unit(evidence.product)}</dd></div><div><dt>Recency</dt><dd>{unit(evidence.recency_weight)}</dd></div><div><dt>Contribution</dt><dd>{unit(evidence.contribution)}</dd></div>
    </dl>
    <details className="sa-more"><summary>Scoring provenance</summary><dl className="sa-factors" aria-label="Evidence scoring provenance">
      <div><dt>Report</dt><dd>{evidence.report_id}</dd></div><div><dt>Model</dt><dd>{evidence.model}</dd></div>
      <div><dt>Request hash</dt><dd style={{ overflowWrap: "anywhere" }}>{evidence.request_hash}</dd></div>
      <div><dt>Scored</dt><dd><time dateTime={evidence.scored_at}>{time(evidence.scored_at)}</time></dd></div>
    </dl></details>
  </div>;
}

const CLASS_LABEL = { equity: "Stocks", crypto: "Crypto" } as const;
export function StockAttentionPanel({ data, failed = false, loading = false, now }: { data: StockAttentionResponse | null; failed?: boolean; loading?: boolean; now: number }) {
  const titleId = useId();
  const view = stockAttentionView(data, failed, loading, now);
  const coverage = data?.coverage;
  const status = { loading: "Loading attention…", unavailable: "Attention unavailable", stale: "Snapshot expired · ranking hidden", empty: "No qualifying stock attention", partial: "Partial coverage", ready: "Ranked attention" }[view.state];
  return <section className="sa-panel" aria-labelledby={titleId} aria-busy={loading} data-state={view.state}>
    <header className="sa-heading"><div><h2 id={titleId}>Market attention <span>{CLASS_LABEL[data?.asset ?? "equity"]} · rolling 4 hours</span></h2><p>Headline evidence worth investigating · not a trading signal</p></div><span className="sa-status" role="status">{status}</span></header>
    {view.ranking.length > 0 ? <ol className="sa-ranking" aria-label="Stocks ranked by attention score" data-lenis-prevent>{view.ranking.map(stock => {
      const evidence = [...stock.evidence].sort((a, b) => b.contribution - a.contribution);
      return <li key={stock.beat_id} value={stock.rank} className="sa-stock"><div className="sa-stock-heading"><span className="sa-rank">#{stock.rank}</span><Link href={workspaceAssetHref(stock.beat_id)} scroll={false}><strong>{stock.ticker}</strong><span>{stock.label}</span></Link><strong className="sa-score" aria-label={`${stock.score.toFixed(1)} out of 100 attention score`}>{stock.score.toFixed(1)}<small>/100</small></strong></div>
        <p className="sa-counts">{stock.evidence_clusters} clusters · {stock.eligible_reports} eligible reports · {stock.source_count} sources</p>
        {evidence[0] ? <Evidence evidence={evidence[0]} strongest /> : <p className="sa-message">Evidence details unavailable.</p>}
        {evidence.length > 1 && <details className="sa-more"><summary>Other contributing clusters ({evidence.length - 1})</summary>{evidence.slice(1).map(row => <Evidence key={row.report_id} evidence={row} />)}</details>}
      </li>;
    })}{view.ranking.length < 5 && coverage && <li className="sa-quiet" aria-label="Why this list is short">
      <span className="sa-caption">Why this list is short</span>
      <p><strong>{coverage.eligible_mappings}</strong> of {coverage.mapping_candidates} mapped headlines cleared the {(data?.gates.identity ?? 0.85).toFixed(2)} identity and {(data?.gates.relevance ?? 0.70).toFixed(2)} relevance floors.</p>
      <p>{coverage.excluded_mappings} below the floor · {coverage.pending_mappings} pending · {coverage.incomplete_mappings} incomplete.</p>
      <p>Bounded fresh-evidence sampling, not a full-market scan. A short list means the window was quiet or the coverage was thin, not that the market was.</p>
    </li>}</ol> : <p className="sa-message" role="status">{view.state === "loading" ? "Reading the persisted four-hour snapshot…" : view.state === "stale" ? "The snapshot passed valid_until. Leaders stay hidden until a fresh read succeeds." : view.state === "unavailable" ? "A current validated snapshot could not be read. No ranking is shown; retry with Refresh or wait for the next automatic read." : view.state === "partial" ? "No qualifying leaders in the processed evidence. Coverage is incomplete; this is not an all-clear." : "No qualifying evidence in the current four-hour publication window."}</p>}
    {coverage && view.state !== "loading" && <p className="sa-coverage">{view.state === "stale" || view.state === "unavailable" ? "Last received coverage (not current): " : "Coverage: "}{coverage.complete_mappings}/{coverage.mapping_candidates} mappings complete · {coverage.pending_mappings} pending · {coverage.feed_rows_ahead_of_cursor} feed rows ahead of catch-up cursor · {coverage.failed_mappings} failed · {coverage.incomplete_mappings} incomplete · {coverage.excluded_mappings} excluded · {coverage.pending_comparisons} comparisons pending · {coverage.failed_comparisons} comparisons failed · worker {coverage.worker_fresh ? "fresh" : "not fresh"} ({coverage.worker_status}){coverage.grouping_truncated ? " · grouping truncated (CPU safety budget reached)" : " · grouping not truncated"}{coverage.truncated || coverage.grouping_truncated ? " · coverage truncated" : " · coverage not truncated"} · mapping scan limit {coverage.mapping_limit} · {coverage.returned_stocks}/{coverage.ranked_stocks} ranked stocks returned</p>}
    <details className="sa-method"><summary>Methodology & limitations</summary><div>
      <p>Published-at window: last four hours. {data?.asset === "crypto" ? "Crypto" : "Equity"} identity gate I ≥ {(data?.gates.identity ?? 0.85).toFixed(2)} and relevance gate R ≥ {(data?.gates.relevance ?? 0.70).toFixed(2)}. I = identity, R = relevance, N = title-only novelty, M = materiality; all are semantic judgments.</p>
      <p><code>q = I * R * N * M</code>; <code>recency = 2^(-age_hours/2)</code>; report contribution = q × recency. Each cluster uses its maximum report contribution, not a sum of repeat reports.</p>
      <p>For the strongest three cluster contributions s1 ≥ s2 ≥ s3 (missing clusters = 0): <code>stock score = 100 * [s1 + (1-s1) * (.25*s2 + (1-.25*s2)*.125*s3)]</code>.</p>
      <p>This is not a calibrated probability, direction or price forecast, or a buy recommendation. Title-only novelty is not verified against comprehensive history. Clusters are model-supported candidates, not verified independent events. Mapping and pair-comparison coverage can be pending, failed, incomplete or truncated; grouping can stop at its CPU safety budget.</p>
      <p>Feed rows ahead of the catch-up cursor measure backfill progress, not necessarily missing imports: some may already be priority-imported.</p>
      <p>Reads use stored judgments only; they do not start a worker or inference. Refresh every 60 seconds; failed refreshes and expired snapshots hide the ranking.</p>
      {data && <p>Snapshot generated <time dateTime={data.generated_at}>{time(data.generated_at)}</time> · valid until <time dateTime={data.valid_until}>{time(data.valid_until)}</time> · publication window <time dateTime={data.window.start}>{time(data.window.start)}</time> – <time dateTime={data.window.end}>{time(data.window.end)}</time>.</p>}
      {data?.limitations.map((limitation, i) => <p key={i}>{limitation}</p>)}
    </div></details>
  </section>;
}

export default function StockAttention({ revision, asset }: { revision: number; asset: "equity" | "crypto" }) {
  const [snapshot, setSnapshot] = useState<{ data: StockAttentionResponse | null; revision: number }>({ data: null, revision });
  const [failed, setFailed] = useState(false), [loading, setLoading] = useState(true), [now, setNow] = useState(0);
  useEffect(() => {
    let alive = true, current: AbortController | null = null, timeout: number | undefined;
    async function read() {
      setNow(Date.now());
      if (document.hidden || current) return;
      const request = new AbortController(); current = request;
      setLoading(true);
      timeout = window.setTimeout(() => request.abort(), 12000);
      try {
        const response = await fetch(`${API_BASE}/v2/attention?asset=${asset}&limit=10`, { cache: "no-store", signal: request.signal });
        if (!response.ok) throw new Error("Attention unavailable");
        const data = StockAttentionResponseSchema.parse(await response.json());
        if (request.signal.aborted) throw new Error("Attention read timed out");
        if (alive) { setSnapshot({ data, revision }); setFailed(false); }
      } catch { if (alive) { setFailed(true); setSnapshot({ data: null, revision }); } }
      finally { window.clearTimeout(timeout); current = null; if (alive) { setLoading(false); setNow(Date.now()); } }
    }
    void read();
    const poll = window.setInterval(read, 60000);
    document.addEventListener("visibilitychange", read);
    return () => { alive = false; current?.abort(); window.clearTimeout(timeout); window.clearInterval(poll); document.removeEventListener("visibilitychange", read); };
  }, [revision, asset]);
  useEffect(() => {
    if (!snapshot.data) return;
    const remaining = Date.parse(snapshot.data.valid_until) - Date.now();
    if (remaining <= 0) { setNow(Date.now()); return; }
    const expiry = window.setTimeout(() => setNow(Date.now()), Math.min(remaining + 1, 2147483647));
    return () => window.clearTimeout(expiry);
  }, [snapshot]);
  const changed = snapshot.revision !== revision;
  return <StockAttentionPanel data={changed ? null : snapshot.data} failed={!changed && failed} loading={changed || loading} now={Math.max(now, Date.now())} />;
}
