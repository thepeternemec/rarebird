"use client";
import { useEffect, useRef, useState } from "react";
import { ChevronLeft, ChevronRight, Copy } from "lucide-react";
import { SEED_BEATS, TypeSafeDataResponseSchema, type TypeSafeRecord } from "@rarebird/contracts";
import { API_BASE } from "./content";
const label = (id: string) => SEED_BEATS.find(asset => asset.beat_id === id)?.ticker ?? id;
const at = (value: string | null) => value ? new Date(value).toLocaleString(undefined, { month: "short", day: "numeric", hour: "2-digit", minute: "2-digit" }) : "Not recorded";
const pretty = (value: unknown) => JSON.stringify(value, null, 2);
export function TypeSafeTrace({ record }: { record: TypeSafeRecord }) {
  const [copied, setCopied] = useState(false);
  useEffect(() => setCopied(false), [record.id]);
  const answers = record.output && typeof record.output === "object" && "answers" in record.output
    ? (record.output as { answers: Record<string, { noul: number }> }).answers : {};

  return <aside className="tw-inspector td-trace" aria-label="Complete TypeSafe input and output">
    <header className="tw-section-title"><h2>TypeSafe AI · full data</h2><button className="tw-quiet-button" type="button" onClick={async () => { try { await navigator.clipboard.writeText(pretty(record)); setCopied(true); } catch { setCopied(false); } }}><Copy size={12} />{copied ? "Copied" : "Copy all"}</button></header>
    <dl className="td-facts"><div><dt>Result</dt><dd>{record.status}</dd></div><div><dt>Scope</dt><dd>{record.scope}</dd></div><div><dt>Requested model</dt><dd>{record.requested_model ?? "Not retained"}</dd></div><div><dt>Returned model</dt><dd>{record.model ?? "No result"}</dd></div><div><dt>Questions</dt><dd>{record.question_count ?? "Not retained"}</dd></div><div><dt>Tokens · input / output</dt><dd>{record.input_tokens ?? "Unknown"} / {record.output_tokens ?? "Unknown"}</dd></div><div><dt>Started</dt><dd>{at(record.started_at)}</dd></div><div><dt>Completed</dt><dd>{at(record.completed_at)}</dd></div></dl>
    <p className="td-assets">Candidate assets: {record.asset_ids.map(label).join(", ") || "None recorded"}</p>
    {record.failure_code && <p role="status" className="td-error">{record.failure_code}</p>}
    <h3>All returned judgments</h3>
    {record.stored_judgments.length ? <div className="td-answers">{record.stored_judgments.map(job => <article key={job.job_id}>
      <p>{job.beat_id ? label(job.beat_id) + " · " : "Report comparison · "}<a href={job.left.url} target="_blank" rel="noreferrer">{job.left.title}</a></p>
      {job.right && <p>Compared with: {job.right.title}</p>}
      <strong>{job.kind === "mapping" ? "Identity" : "Same development"}: {job.probability_1 == null ? job.status : `${(job.probability_1 * 100).toFixed(1)}%`} · {job.kind === "mapping" ? "Relevance" : "Duplicate"}: {job.probability_2 == null ? job.status : `${(job.probability_2 * 100).toFixed(1)}%`}</strong>
    </article>)}</div> : Object.keys(answers).length ? <div className="td-answers">{Object.entries(answers).map(([key, answer]) => <article key={key}><p>{key}</p><strong>{(answer.noul * 100).toFixed(1)}%</strong></article>)}</div> : <p className="tw-small-note">No validated answer was recorded for this call.</p>}
    <div className="td-json-grid">
      <section><h3>Input · state and questions</h3>
        {record.capture === "legacy" && <p className="tw-small-note">The original request JSON was not saved for this historical call. Retained evidence is not a reconstructed request.</p>}
        <pre tabIndex={0} aria-label="TypeSafe input JSON">{pretty(record.input ?? { original_request: "not_recorded", retained_evidence: record.stored_judgments.map(job => ({ kind: job.kind, beat_id: job.beat_id, left: job.left, right: job.right, market: job.market })) })}</pre>
      </section>
      <section><h3>Output · complete validated response</h3><pre tabIndex={0} aria-label="TypeSafe output JSON">{pretty(record.output ?? { original_response: "not_recorded", stored_judgments: record.stored_judgments })}</pre></section>
      <section className="td-request-metadata"><h3>Request metadata</h3><pre tabIndex={0} aria-label="TypeSafe request metadata">{JSON.stringify({ id: record.id, capture: record.capture, request_id: record.request_id, request_hash: record.request_hash, failure_code: record.failure_code })}</pre></section>
    </div>
  </aside>;
}
export default function TypeSafeActivity({ beatId, revision, onSelect, selectedId }: { beatId: string; revision: number; onSelect: (row: TypeSafeRecord | null) => void; selectedId?: string }) {
  const [all, setAll] = useState(false), [records, setRecords] = useState<TypeSafeRecord[]>([]);
  const [before, setBefore] = useState<string | null>(null), [page, setPage] = useState(0), [state, setState] = useState("loading");
  const fallback = useRef(false);
  const paging = useRef<AbortController | null>(null);
  useEffect(() => {
    paging.current?.abort();
    const controller = new AbortController(); setState("loading");
    const params = new URLSearchParams({ limit: "10", ...(!all ? { beat_id: beatId } : {}) });
    void fetch(`${API_BASE}/v2/typesafe-data?${params}`, { signal: AbortSignal.any([controller.signal, AbortSignal.timeout(20000)]), cache: "no-store" })
      .then(async response => { const data = TypeSafeDataResponseSchema.parse(await response.json()); if (!response.ok || data.status !== "ready") throw new Error(); return data; })
      .then(data => {
        if (controller.signal.aborted) return;
        if (!all && !data.records.length && !fallback.current) { fallback.current = true; setAll(true); return; }
        setRecords(data.records); setBefore(data.pagination.next_before); setPage(0); setState("ready"); onSelect(data.records[0] ?? null);
      }).catch(() => { if (!controller.signal.aborted) setState("error"); });
    return () => { controller.abort(); paging.current?.abort(); };
  }, [beatId, revision, all, onSelect]);
  async function older() {
    if (!before || state === "loading") return;
    const controller = new AbortController(); paging.current = controller;
    setState("loading");
    try {
      const params = new URLSearchParams({ limit: "10", before, ...(!all ? { beat_id: beatId } : {}) });
      const response = await fetch(`${API_BASE}/v2/typesafe-data?${params}`, { signal: AbortSignal.any([controller.signal, AbortSignal.timeout(20000)]), cache: "no-store" });
      const data = TypeSafeDataResponseSchema.parse(await response.json()); if (!response.ok || data.status !== "ready") throw new Error();
      if (controller.signal.aborted) return;
      setRecords(previous => [...previous, ...data.records]); setBefore(data.pagination.next_before); setPage(Math.floor(records.length / 2)); setState("ready"); onSelect(data.records[0] ?? null);
    } catch { if (!controller.signal.aborted) setState("error"); }
  }
  const shown = records.slice(page * 2, page * 2 + 2);
  return <section className="td-activity" aria-label="All TypeSafe processing data">
    <header><h2>TypeSafe AI data</h2><select aria-label="TypeSafe data scope" value={all ? "all" : "asset"} onChange={event => { fallback.current = true; setRecords([]); onSelect(null); setAll(event.target.value === "all"); }}><option value="asset">Selected asset</option><option value="all">All processed assets</option></select></header>
    <p className="td-scope">{all ? "Global processing history · each call names its own candidate assets." : `${label(beatId)} · every retained result, including rejected mappings and older source reports.`}</p>
    {state === "error" && !!shown.length && <p role="status" className="td-error">Refresh failed; showing the previously loaded calls.</p>}
    {shown.map(record => <button key={record.id} className="td-request" type="button" aria-pressed={record.id === selectedId} onClick={() => onSelect(record)}><span><strong>{record.asset_ids.slice(0, 4).map(label).join(" · ") || "Model call"}</strong><small>{at(record.started_at)} · {record.model ?? record.requested_model} · {record.scope}</small></span><span>{record.question_count ?? "Unknown"} questions<strong>{record.status}</strong></span></button>)}
    {!shown.length && <p className="td-empty" role="status">{state === "loading" ? "Reading stored TypeSafe data…" : state === "error" ? "TypeSafe data is temporarily unavailable." : "No retained calls in this scope. Choose All processed assets to inspect the engine."}</p>}
    {!!records.length && <footer><span>{page * 2 + 1}–{Math.min(page * 2 + 2, records.length)} of {records.length}{before ? "+" : ""} · click a call for every input and output</span><div><button type="button" aria-label="Previous TypeSafe calls" disabled={!page} onClick={() => setPage(page - 1)}><ChevronLeft size={12} /></button><button type="button" aria-label="Next TypeSafe calls" disabled={(page + 1) * 2 >= records.length} onClick={() => setPage(page + 1)}><ChevronRight size={12} /></button>{before && <button type="button" onClick={older}>Older calls</button>}</div></footer>}
  </section>;
}
