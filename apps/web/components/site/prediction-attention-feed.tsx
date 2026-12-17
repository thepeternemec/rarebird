"use client";

import { ArrowDown, ArrowUpRight } from "lucide-react";
import type { PredictionAttentionStory, PredictionEvidence } from "@/lib/prediction-evidence";
import { workspaceAssetHref } from "@/lib/workspace-links";
import { traderTime } from "./trader-evidence-panel";
import "./home-attention-preview.css";

function SavedContext({ row }: { row: PredictionEvidence }) {
  return <section className="prediction-saved-context" aria-label={`Saved ${row.ticker} attention context`}>
    <div className="prediction-context-label"><a href={workspaceAssetHref(row.beat_id)}>{row.ticker} · {row.label} <ArrowUpRight size={11} aria-hidden="true" /></a><span>{row.attention ? `${row.attention.score.toFixed(1)} attention /100` : "Attention not assessed"}</span></div>
    <dl><div><dt>What changed</dt><dd>{row.attention?.what_changed.trim() || "No saved change summary. Read the original report for the reported development."}</dd></div>
      {row.attention && <div><dt>Why now</dt><dd>{row.attention.why_now.trim() || "Not supplied in the saved assessment."}</dd></div>}</dl>
    <details className="prediction-saved-details"><summary>Saved evidence & provenance</summary>
      <p>Asset identity {(row.scores.identity * 100).toFixed(0)}% · Relevance {(row.scores.relevance * 100).toFixed(0)}% · Novelty {(row.scores.novelty * 100).toFixed(0)}% · Materiality {(row.scores.materiality * 100).toFixed(0)}%. These are asset judgments, not contract-fit scores.</p>
      <p>Report scoring: {row.model ?? "Model not supplied"} · Scored {traderTime(row.scored_at)} · Request hash: {row.request_hash ?? "Not supplied"}.</p>
      {row.attention && <p>Saved asset finding: {row.attention.finding.replaceAll("_", " ")} · Assessed {traderTime(row.attention.evaluated_at)} · Attention expires {traderTime(row.attention.expires_at)}.</p>}
      <p>Evidence expires {traderTime(row.expires_at)} · Report {row.report_id}.</p>
    </details>
  </section>;
}

export function PredictionAttentionFeed({ stories, feedState, marketState, onOpen }: {
  stories: PredictionAttentionStory[];
  feedState: string;
  marketState: string;
  onOpen: (marketId: string, reportId: string) => void;
}) {
  const candidateCount = new Set(stories.flatMap(story => story.contracts.map(contract => contract.id))).size;
  return <section className="prediction-attention" aria-label="Market attention">
    <header className="tw-section-title"><h2>Market attention</h2><span>{feedState === "loading" ? "Reading saved feed…" : feedState === "error" ? "Feed unavailable" : `${stories.length} stories · ${candidateCount} candidate contracts`}</span></header>
    <p>Stories with candidate contracts first. Saved attention describes the linked asset; candidate contracts are topic matches, not checked resolution matches.</p>
    {stories.length ? <ul className="prediction-attention-cards" aria-label="Collected stories and candidate contracts" tabIndex={0}>
      {stories.map(story => {
        const contractButton = (contract: PredictionAttentionStory["contracts"][number]) => <li key={contract.id}><button type="button" onClick={() => onOpen(contract.id, story.report_id)} aria-label={`Open candidate contract: ${contract.question}`}><span>{contract.question}</span><ArrowDown size={14} aria-hidden="true" /></button></li>;
        return <li key={story.report_id}><article className="ha-card prediction-attention-card" data-report-id={story.report_id}>
          <p className="prediction-story-meta">{story.source} · <time dateTime={story.published_at}>{traderTime(story.published_at)}</time></p>
          <h3><a href={story.url} target="_blank" rel="noreferrer">{story.title} <ArrowUpRight size={13} aria-hidden="true" /></a></h3>
          <SavedContext row={story.contexts[0]} />
          {story.contexts.length > 1 && <details className="prediction-other-contexts"><summary>{story.contexts.length - 1} more saved asset context{story.contexts.length > 2 ? "s" : ""}</summary>{story.contexts.slice(1).map(row => <SavedContext key={row.beat_id} row={row} />)}</details>}
          <footer><div className="prediction-contract-heading"><strong>Candidate contracts · {story.contracts.length}</strong><span>Market fit not checked</span></div>
            {story.contracts.length ? <><ul className="prediction-story-contracts">{story.contracts.slice(0, 2).map(contractButton)}</ul>
              {story.contracts.length > 2 && <details className="prediction-other-contracts"><summary>Show {story.contracts.length - 2} more candidate contracts</summary><ul className="prediction-story-contracts">{story.contracts.slice(2).map(contractButton)}</ul></details>}</>
              : <p className="prediction-no-contracts">{marketState === "loading" ? "Reading contract snapshot…" : marketState === "error" ? "Contract snapshot unavailable. The saved story is still available." : "No candidate contract in the loaded snapshot. This is not a full-market search."}</p>}
          </footer>
        </article></li>;
      })}
    </ul> : <div className="ha-empty"><p>{feedState === "loading" ? "Reading collected reporting…" : feedState === "error" ? "The saved news feed is unavailable. Refresh to retry; no substitute headlines are generated." : "No unexpired accepted stories in this saved snapshot. Missing coverage does not mean nothing happened."}</p></div>}
    <div className="prediction-attention-foot"><span>Scroll through stories · Open a candidate to inspect its rules and this report below</span><span>Opening a story or contract never runs AI</span></div>
  </section>;
}
