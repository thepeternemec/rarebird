"use client";

import { useState } from "react";
import { CloudLayers } from "./cloud-layers";
import { ArrowDown, ArrowUpRight, Pause, Play } from "lucide-react";
import type { PredictionAttentionStory, PredictionEvidence } from "@/lib/prediction-evidence";
import { predictionMarketHref } from "@/lib/prediction-evidence";
import { workspaceAssetHref } from "@/lib/workspace-links";
import { traderTime } from "./trader-evidence-panel";
import "./home-attention-preview.css";

function SavedContext({ row, duplicate = false }: { row: PredictionEvidence; duplicate?: boolean }) {
  const tabIndex = duplicate ? -1 : undefined;
  return <section className="prediction-saved-context" aria-label={`Saved ${row.ticker} attention context`}>
    <div className="prediction-context-label"><a href={workspaceAssetHref(row.beat_id)} tabIndex={tabIndex}>{row.ticker} · {row.label} <ArrowUpRight size={11} aria-hidden="true" /></a><span>{row.attention ? `${row.attention.score.toFixed(1)} attention /100` : "Attention not assessed"}</span></div>
    <dl><div><dt>What changed</dt><dd>{row.attention?.what_changed.trim() || "No saved change summary. Read the original report for the reported development."}</dd></div>
      {row.attention && <div><dt>Why now</dt><dd>{row.attention.why_now.trim() || "Not supplied in the saved assessment."}</dd></div>}</dl>
    <details className="prediction-saved-details"><summary tabIndex={tabIndex}>Saved evidence & provenance</summary>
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
  const [paused, setPaused] = useState(false);
  const [showAll, setShowAll] = useState(false);
  const linkedStories = stories.filter(story => story.contracts.length > 0);
  const visibleStories = showAll ? stories : linkedStories;
  const candidateCount = new Set(visibleStories.flatMap(story => story.contracts.map(contract => contract.id))).size;
  // Match Stocks/Crypto: two equal groups make the leftward loop seamless,
  // with enough visual copies to fill wide screens even with one saved story.
  const loopRows = visibleStories.length ? Array.from({ length: Math.max(6, visibleStories.length) }, (_, index) => visibleStories[index % visibleStories.length]!) : [];
  const storyCard = (story: PredictionAttentionStory, duplicate: boolean) => {
        const tabIndex = duplicate ? -1 : undefined;
         const contractButton = (contract: PredictionAttentionStory["contracts"][number]) => <li key={contract.id}>
           <button type="button" tabIndex={tabIndex} onClick={() => onOpen(contract.id, story.report_id)} aria-label={`Open candidate contract: ${contract.question}`}><span>{contract.question}<small>Inspect story <ArrowDown size={12} aria-hidden="true" /></small></span></button>
           {predictionMarketHref(contract) && <a href={predictionMarketHref(contract)!} target="_blank" rel="noreferrer" tabIndex={tabIndex} aria-label={`Open on Polymarket: ${contract.question}`}>Polymarket <ArrowUpRight size={12} aria-hidden="true" /></a>}
         </li>;
        return <article className="ha-card prediction-attention-card" data-report-id={duplicate ? undefined : story.report_id}>
          <p className="prediction-story-meta">{story.source} · <time dateTime={story.published_at}>{traderTime(story.published_at)}</time></p>
          <h3><a href={story.url} target="_blank" rel="noreferrer" tabIndex={tabIndex}>{story.title} <ArrowUpRight size={13} aria-hidden="true" /></a></h3>
           <footer><div className="prediction-contract-heading"><strong>Polymarket candidates · {story.contracts.length}</strong><span>Market fit not checked</span></div>
            {story.contracts.length ? <><ul className="prediction-story-contracts">{story.contracts.slice(0, 2).map(contractButton)}</ul>
              {story.contracts.length > 2 && <details className="prediction-other-contracts"><summary tabIndex={tabIndex}>Show {story.contracts.length - 2} more candidate contracts</summary><ul className="prediction-story-contracts">{story.contracts.slice(2).map(contractButton)}</ul></details>}</>
              : <p className="prediction-no-contracts">{marketState === "loading" ? "Reading contract snapshot…" : marketState === "error" ? "Contract snapshot unavailable. The saved story is still available." : "No candidate contract in the loaded snapshot. This is not a full-market search."}</p>}
           </footer>
           <SavedContext row={story.contexts[0]} duplicate={duplicate} />
           {story.contexts.length > 1 && <details className="prediction-other-contexts"><summary tabIndex={tabIndex}>{story.contexts.length - 1} more saved asset context{story.contexts.length > 2 ? "s" : ""}</summary>{story.contexts.slice(1).map(row => <SavedContext key={row.beat_id} row={row} duplicate={duplicate} />)}</details>}
        </article>;
  };
  return <section className="prediction-attention" aria-label="Market attention">
     <header className="tw-focus">
       <div className="tw-ribbon" aria-hidden="true"><CloudLayers variant="ribbon" paused={paused} /></div>
       <div><h2>Market <span>attention</span></h2>
         <p>Explore related headlines, then check whether the news fits the Polymarket rules.</p>
       </div>
       <div className="ha-controls"><span>{feedState === "loading" ? "Reading saved feed…" : feedState === "error" ? "Feed unavailable" : `${visibleStories.length} stories · ${candidateCount} Polymarket candidates`}</span>
       <button type="button" className="ha-motion-toggle" aria-label={visibleStories.length > 0 ? (paused ? "Resume attention feed" : "Pause attention feed") : (paused ? "Resume animation" : "Pause animation")} aria-pressed={paused} onClick={() => setPaused(value => !value)}>{paused ? <Play size={14} aria-hidden="true" /> : <Pause size={14} aria-hidden="true" />}<span>{paused ? "Resume" : "Pause"}</span></button>
     </div></header>
     {stories.length > 0 && <div className="prediction-feed-coverage" role="group" aria-label="News coverage">
       <button type="button" aria-pressed={!showAll} onClick={() => setShowAll(false)}>With Polymarket candidates ({linkedStories.length})</button>
       <button type="button" aria-pressed={showAll} onClick={() => setShowAll(true)}>All collected stories ({stories.length})</button>
     </div>}
     {visibleStories.length ? <div className="ha-marquee prediction-attention-marquee" data-paused={paused ? "true" : "false"} onPointerDownCapture={() => setPaused(true)}>
       <div className="ha-track" style={{ animationDuration: `${loopRows.length * 10}s` }}>
         <ul className="ha-group prediction-attention-cards" aria-label="Collected stories and candidate contracts">{loopRows.map((story, index) => <li key={`${story.report_id}:${index}`} className={index >= visibleStories.length ? "ha-repeat" : undefined} aria-hidden={index >= visibleStories.length ? true : undefined}>{storyCard(story, index >= visibleStories.length)}</li>)}</ul>
        <ul className="ha-group prediction-attention-cards ha-group-copy" aria-hidden="true">{loopRows.map((story, index) => <li key={`${story.report_id}:copy:${index}`}>{storyCard(story, true)}</li>)}</ul>
      </div>
     </div> : <div className="ha-empty"><p>{feedState === "loading" ? "Reading collected reporting…" : feedState === "error" ? "The saved news feed is unavailable. Refresh to try again." : stories.length && marketState === "loading" ? "Reading Polymarket contract snapshot…" : stories.length && marketState === "error" ? "Polymarket contract snapshot unavailable. Choose All collected stories to read saved reporting." : stories.length ? "No Polymarket candidates for these collected stories in the loaded snapshot. Choose All collected stories to read them. This is not a full-market search." : "No unexpired accepted stories in this saved snapshot. Missing coverage does not mean nothing happened."}</p></div>}
    {visibleStories.length > 0 && <div className="prediction-attention-foot"><span>Pause to read. Open a question to compare the story with its rules.</span><span>Opening a story or contract never runs AI</span></div>}
  </section>;
}
