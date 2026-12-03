"use client";

import { useEffect, useId, useRef, useState } from "react";
import { ArrowRight, ArrowUpRight, Sparkles } from "lucide-react";
import { requestsResearchEvidence } from "@rarebird/contracts";
import type { ResearchResponse } from "@rarebird/contracts";
import { requestResearch } from "./research-request";
import "./research-question.css";

const EXAMPLES = [
  "What newly deserves attention?",
  "Why was Bitcoin flagged?",
  "What would invalidate the NVIDIA assessment?",
];

export default function ResearchQuestion({ beatIds, label, compact = false }: {
  beatIds?: string[]; label?: string; compact?: boolean;
}) {
  const id = useId();
  const [question, setQuestion] = useState("");
  const [result, setResult] = useState<ResearchResponse | null>(null);
  const [reveal, setReveal] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const active = useRef<AbortController | null>(null);
  const revision = useRef(0);
  useEffect(() => () => { revision.current++; active.current?.abort(); }, []);

  async function research(text: string, selected?: string[]) {
    if (text.trim().length < 3) return;
    if (result && /^(?:please\s+)?(?:show|give)(?:\s+me)?(?:\s+the)?(?:\s+supporting)?\s+(?:evidence|sources|citations|proof)[.!?]?$/i.test(text.trim())) { setQuestion(text); setReveal(true); return; }
    active.current?.abort();
    const controller = new AbortController();
    active.current = controller;
    const current = ++revision.current;
    const timeout = window.setTimeout(() => controller.abort(), 45000);
    setQuestion(text); setLoading(true); setError(""); setReveal(false); setResult(null);
    try {
      const data = await requestResearch(text, selected ?? beatIds ?? result?.assets.map(asset => asset.beat_id), controller.signal);
      if (current === revision.current) setResult(data);
    } catch (cause) {
      if (current === revision.current) setError(controller.signal.aborted ? "The request took too long. Please try again." : cause instanceof Error ? cause.message : "Research is unavailable.");
    } finally {
      window.clearTimeout(timeout);
      if (current === revision.current) setLoading(false);
    }
  }
  return (
    <section id="ask-rarebird" className={"research-question" + (compact ? " research-question-compact" : "")} aria-label="Ask Rarebird">
      <div className="research-question-heading"><Sparkles size={15} aria-hidden="true" /><span>ASK RAREBIRD{label ? " · " + label : ""}</span></div>
      <form onSubmit={event => { event.preventDefault(); void research(question); }}>
        <label htmlFor={id}>{compact ? "Explore the attention findings" : "Ask what deserves attention, why it was flagged or what would change the assessment."}</label>
        <div className="research-question-input">
          <textarea id={id} rows={compact ? 1 : 2} value={question} onChange={event => setQuestion(event.target.value)}
            minLength={3} maxLength={600} required placeholder={label ? "Why was " + label + " flagged?" : "What newly deserves attention?"} />
          <button type="submit" disabled={loading || question.trim().length < 3} aria-label="Ask Rarebird"><ArrowRight size={19} /></button>
        </div>
      </form>
      {!compact && !result && !loading && <div className="research-question-examples">{EXAMPLES.map(text =>
        <button type="button" key={text} onClick={() => void research(text)}>{text}<ArrowUpRight size={12} /></button>)}</div>}
      <div aria-live="polite" aria-busy={loading}>
        {loading && <p className="research-question-loading" role="status"><span aria-hidden="true" />Reading the attention findings and their supporting evidence…</p>}
        {error && <p role="status">{error}</p>}
        {result && <div className="research-question-result">
          <ResearchDetails key={result.generated_at + result.question + reveal} result={result} showReasoning={reveal || requestsResearchEvidence(result.question)} onSelect={beatId => void research(result.question, [beatId])} />
        </div>}
      </div>
      {!compact && <p className="research-question-note">A clear answer first. Open the evidence whenever you want to check the sources.</p>}
    </section>
  );
}

export function ResearchDetails({ result, onSelect, showReasoning = false }: {
  result: ResearchResponse; onSelect?: (beatId: string) => void; showReasoning?: boolean;
}) {
  const [expanded, setExpanded] = useState(showReasoning);
  const evidenceId = useId();
  return <>
    {result.answer ? <p className="research-question-answer">{result.answer.answer}</p> : <p role="status">{result.message}</p>}
    {onSelect && result.candidates.length > 0 && <div className="research-question-candidates">{result.candidates.map(asset =>
      <button type="button" key={asset.beat_id} onClick={() => onSelect(asset.beat_id)}>{asset.label} · {asset.ticker} · {asset.asset === "crypto" ? "Crypto" : "Stock"}</button>)}</div>}
    {(result.evidence.length > 0 || result.answer) && <button className="research-evidence-toggle" type="button" aria-expanded={expanded} aria-controls={evidenceId} onClick={() => setExpanded(value => !value)}>{expanded ? "Hide evidence" : "Show evidence"}<ArrowUpRight size={13} aria-hidden="true" /></button>}
    {expanded && <div id={evidenceId} className="research-support" role="region" aria-label="Supporting evidence">
      {result.answer?.reasoning.map((reason,index) => <div className="research-question-reason" key={index}><p>{reason.claim}</p><div className="research-question-sources">{reason.evidence_ids.map(eid => {
        const item = result.evidence.find(e => e.id === eid);
        return item ? <a key={eid} href={item.url} target="_blank" rel="noreferrer">{item.source}<ArrowUpRight size={11} /></a> : null;
      })}</div></div>)}
      {result.answer && result.answer.unknowns.length > 0 && <><h4>What remains uncertain</h4><ul>{result.answer.unknowns.map(text => <li key={text}>{text}</li>)}</ul></>}
      {result.answer && <><h4>What to check next</h4><ul>{result.answer.next_checks.map(text => <li key={text}>{text}</li>)}</ul></>}
      {!!result.attention_assessments?.length && <><h4>Shared attention assessments</h4>{result.attention_assessments.map(item => <div className="research-question-evidence" key={item.id}><p>{item.what_changed}</p><p>{item.why_now}</p><p>Invalidation: {item.invalidation}</p><small>Assessment {item.id} · {item.attention_score.toFixed(1)}/100 heuristic attention · {item.jev.model} · evaluated {new Date(item.evaluated_at).toLocaleString("en-GB", { timeZone: "UTC" })} UTC · expires {new Date(item.expires_at).toLocaleString("en-GB", { timeZone: "UTC" })} UTC</small></div>)}</>}
      <h4>Sources and dates</h4>
      {result.evidence.map(item => <div className="research-question-evidence" key={item.id}><a href={item.url} target="_blank" rel="noreferrer">{item.text}<ArrowUpRight size={12} /></a><small>{item.source} · {new Date(item.observed_at).toLocaleString("en-GB", {timeZone:"UTC"})} UTC · {item.freshness}</small></div>)}
      <h4>Coverage</h4><ul>{result.limitations.map(text => <li key={text}>{text}</li>)}</ul>
    </div>}
  </>;
}
