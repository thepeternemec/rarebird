import { ArrowUpRight, ChevronDown } from "lucide-react";
import type { AttentionAssessmentFeedResponse } from "@rarebird/contracts/attention-assessment";
import { money, signed, rounded, type Reaction } from "@/lib/market-reactions";
import type { OpeningCandidate } from "@/lib/prediction-openings";
import { type derivatives, evidenceTiming, nextCheck, reportPosition, storyCue, storyPairing, storyPriceWatch } from "@/lib/signal-desk";

const clock = (at: number) => new Date(at).toISOString().slice(11,16);
function Return({ label, value }: {label: string; value: number}) {
  const rounded = Number(value.toFixed(2));
  return <div><span>{label}</span><b data-direction={rounded>0?"up":rounded<0?"down":"flat"}>{rounded>0?"+":""}{rounded.toFixed(2)}%</b></div>;
}

function ReportScores({ row }: { row: OpeningCandidate }) {
  const scores = row.evidence[0]?.scores;
  if (!scores) return null;
  return <div className="attention-scores" role="group" aria-label="TypeSafe AI report scores out of 100">
    {([["Relevance", scores.relevance], ["Novelty", scores.novelty], ["Materiality", scores.materiality]] as const).map(([label, value]) => {
      const score = Math.round(value * 100);
      return <div key={label}>
        <span>{label}</span><b>{score}<small>/100</small></b>
        <i aria-hidden="true"><i style={{width: score + "%"}}/></i>
      </div>;
    })}
  </div>;
}

export default function ReportContext({ row, feed, now, related, positions, pulse }: {
  pulse?: Reaction;
  positions: ReturnType<typeof derivatives>["positions"];
  row: OpeningCandidate; feed?: AttentionAssessmentFeedResponse | null; now: number; related?: OpeningCandidate[];
}) {
  const lead = row.evidence[0];
  const pairing = storyPairing(row, now);
  const priceWatch = storyPriceWatch(row, now);
  const timing = evidenceTiming(row, feed, now);
  const perp = timing ? null : reportPosition(row,positions);
  const links = related?.filter(other => other.id !== row.id);
  if (row.kind !== "stock" && row.kind !== "crypto") return <>
    {lead && <a className="rd-related" href={lead.url} target="_blank" rel="noopener noreferrer">
      <small>Related reporting · {lead.source} <ArrowUpRight size={13}/></small>
      {lead.title}
    </a>}
    <p className="of-check"><strong>Check</strong>{row.kind === "polymarket" ? "The story shares a topic. Check the exact outcome, source and deadline in the rules." : row.guidance.nextCheck}</p>
  </>;
  const assessment = row.assessment;
  const attention = assessment && <div><span>Attention</span><b>{assessment.score.toFixed(1)}<small>/100</small></b></div>;
  if (!lead) return <div className="rd-context">
    <div className="rd-evidence">
      <div><span>{row.marketCaption}</span><b data-direction={row.changeDirection}>{row.marketValue}</b></div>
      {attention}
    </div>
    <p className="of-check"><strong>Watch next</strong>{row.guidance.nextCheck}</p>
    {assessment && <details className="rd-sources">
      <summary>View evidence<ChevronDown size={16}/></summary>
      <p>{assessment.why}</p>
      <p>The attention score ranks this finding for review. It does not predict the direction of the next price move.</p>
    </details>}
  </div>;
  const scores = lead.scores;
  return <div className="rd-context">
    {pairing ? <div className="rd-evidence">
      <div><span>{pairing.minute ? "1m close range" : "Price range"}</span><b>{pairing.minute?.range ?? "Under 0.5%"}</b></div>
      <div><span>{pairing.venue} odds range</span><b>Under 2 points</b></div>
    </div> : priceWatch ? <div className="rd-evidence">
      <div><span>{priceWatch.label}</span><b>{priceWatch.range}</b></div>
      <div><span>Odds</span><b>Unverified</b></div>
    </div> : perp ? <div className="rd-evidence">
      <div><span>Hyperliquid</span><b>Last {perp.minutes} min</b></div>
      <Return label="Perp price" value={perp.price}/>
      <Return label="Open interest" value={perp.interest}/>
    </div> : timing || attention ? <div className="rd-evidence">
      <div>
        <span>{storyCue(row, timing?.phase)}</span>
        <b>{timing ? timing.label : "Report only"}</b>
      </div>
      {timing ? <div>
        <span>{timing.minutes} min move</span>
        <b data-direction={row.changeDirection}>{row.change}</b>
      </div> : null}
      {attention}
    </div> : null}
    <ReportScores row={row}/>
    {!pairing && !priceWatch && pulse?.quote && <a className="rd-signal-quote" href={pulse.quote.href}>
      <span>{pulse.quote.venue} · {row.subject} above {money(pulse.quote.strike)}? <ArrowUpRight size={14}/></span>
      <b>Yes {rounded(pulse.quote.yes)}¢{pulse.quote.points!=null && ` · ${signed(pulse.quote.points)} pp in ${pulse.minutes} min`}</b>
    </a>}
    <p className="of-check"><strong>Watch next</strong>{pulse?.quote && !row.development ? pulse.watch : nextCheck(row)}</p>
    {!!links?.length && <div className="rd-link-row" aria-label="Same asset, different settlement rules">
      {[...new Set(links.map(link=>link.categoryLabel))].map(venue=>{
        const link=links.find(l=>l.categoryLabel===venue)!;
        return <a key={link.id} href={link.href} title={link.title}>{venue}<ArrowUpRight size={14}/></a>;
      })}
    </div>}
    <details className="rd-sources">
      <summary>View evidence{links?.length ? ` · ${links.length} ${row.subject} market${links.length===1?"":"s"}` : ""}<ChevronDown size={16}/></summary>
      {timing && <p>Report at {clock(Date.parse(lead.published_at))} UTC. Price measured {clock(timing.start)}–{clock(timing.end)} UTC. {timing.phase === "before"
        ? "This move predates the report." : timing.phase === "overlap" ? "The window includes trading before and after the story." : "Timing alone doesn’t show what caused the move."}</p>}
      {perp && <p>Hyperliquid mark and open interest from {clock(perp.start)} to {clock(perp.end)} UTC. Both measurements follow publication. Other events could explain the move.</p>}
      {pairing && <p>{pairing.minute?.description ?? `Price and market odds were sampled around publication through ${pairing.time} UTC.`} Moves between samples can be missed.</p>}
      {priceWatch && <p>{priceWatch.description}</p>}
      {!pairing && !priceWatch && !timing && !perp && <p>No verified price window for this report.</p>}
      {assessment && <p>{assessment.why}</p>}
      {scores && <p>{row.jevModel ?? "Jev"} rated the report {Math.round(scores.novelty*100)}/100 for novelty and {Math.round(scores.materiality*100)}/100 for materiality. These scores describe the reporting.</p>}
      {row.evidence.slice(1).map(item=><a href={item.url} key={item.report_id} target="_blank" rel="noopener noreferrer"><span>{item.source} · {item.title}</span><ArrowUpRight size={16}/></a>)}
      {!!links?.length && <>
        <p>These markets cover the same asset. Check each outcome and deadline separately.</p>
        <div className="rd-contracts">{links.map(link=><a key={link.id} href={link.href}><span>{link.categoryLabel} · {link.title}</span><ArrowUpRight size={16}/></a>)}</div>
      </>}
    </details>
  </div>;
}
