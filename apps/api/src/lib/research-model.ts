import type { ResearchAnswer, ResearchEvidence } from "@rarebird/contracts";
import { researchEvidenceRole, validateResearchAnswer } from "./research-core.js";

/** Explain saved Jev judgments and attributed reporting without invoking another model. */
export type ResearchModelInput = {
  question: string; intent: string; context: string; assets: unknown[];
  evidence: ResearchEvidence[]; limitations: string[];
};
const unit = (value: unknown): value is number => typeof value === "number" && Number.isFinite(value) && value >= 0 && value <= 1;
const citable = (item: ResearchEvidence) => !/[<>]|https?:\/\/|www\./i.test(item.text);
const fresh = (item: ResearchEvidence, now: number) => item.freshness === "fresh" && Number.isFinite(Date.parse(item.observed_at))
  && Date.parse(item.observed_at) <= now && now-Date.parse(item.observed_at)<=86400000;

/** Missing judgments remain unknown; they cannot boost a report's rank. */
export function judgmentStrength(item: ResearchEvidence): number {
  const j = item.judgments;
  if (!j || !unit(j.identity) || !unit(j.relevance) || !unit(j.novelty) || !unit(j.materiality) || j.identity < .75 || j.relevance < .6) return 0;
  return j.identity*j.relevance*j.novelty*j.materiality;
}
function labelFor(item: ResearchEvidence, assets: unknown[]): string {
  const row=assets.find(asset => asset && typeof asset === "object" && "beat_id" in asset && asset.beat_id===item.beat_id) as {label?:string;ticker?:string}|undefined;
  // A numeric proper name must not look like a newly invented financial figure.
  const label = row?.label && !/\d/.test(row.label) ? row.label : row?.ticker && !/\d/.test(row.ticker) ? row.ticker : "this asset";
  return label.slice(0,60);
}
function headline(text: string, maximum: number): string {
  if(text.length<=maximum) return text;
  const end=text.lastIndexOf(" ",maximum);
  return end>0?text.slice(0,end)+"…":text;
}
function meaning(item: ResearchEvidence): string {
  const role=researchEvidenceRole(item), text=item.text, j=item.judgments!;
  if(role==="ownership_filing") return "A holder's reported position does not establish current buying pressure or a change in the business.";
  if(role==="opinion_or_valuation_commentary") return "This is an opinion about the outlook; the useful check is whether company or network data supports it.";
  if(j.materiality!=null&&j.materiality<.6) return "This report alone offers limited evidence of a change in the outlook.";
  if(/\b(hack|exploit|breach|outage|security incident)\b/i.test(text)) return "If confirmed, the issue could affect operations or trust; the available report does not quantify the wider impact.";
  if(/\b(lawsuit|regulat\w*|antitrust|investigation|court|approval)\b/i.test(text)) return "The issue is whether this changes costs, restrictions or the ability to operate; the available report does not establish that effect.";
  if(/\b(revenue|earnings|profit|demand|shipments|sales|guidance|orders|contract)\b/i.test(text)) return "The development could matter for sales or profit expectations.";
  if(role==="price_commentary" || /\b(price|shares?|stocks?|bitcoin|ethereum)\b.{0,65}\b(dives?|jumps?|slumps?|rall(?:y|ies)|surges?|falls?|rises?|slides?|sell.off)\b/i.test(text)) return "This describes market activity, but a reported explanation is not proof of what caused the move.";
  if(unit(j.favorable)&&unit(j.adverse)) {
    if(j.favorable>=.6&&j.adverse>=.6) return "The report contains both favorable and adverse elements, so the overall effect remains uncertain.";
    if(j.favorable>=.75&&j.adverse<.4) return "The reported development could support the outlook if confirmed; its financial effect remains uncertain.";
    if(j.adverse>=.75&&j.favorable<.4) return "The reported development could put pressure on the outlook if confirmed; its financial effect remains uncertain.";
  }
  return j.materiality!=null&&j.materiality<.6 ? "This report alone offers limited evidence of a change in the outlook." : "The development may matter if it changes expectations, but its effect is not established by the available reporting.";
}
function questionLimit(input: ResearchModelInput, lead: ResearchEvidence, now: number): string {
  if(input.intent==="drivers") return input.evidence.some(e=>e.kind==="measurement"&&/^(quote:|venue-quote:|market:)/.test(e.id)&&fresh(e,now))
    ? "The available price observations do not establish that this report caused the move."
    : "A fresh measured price move is missing, so I cannot connect the reporting to an observed market reaction.";
  if(input.intent==="risk") return "The available reporting does not quantify the downside or establish a complete risk assessment.";
  if(input.intent==="timing") return "This reporting does not establish a future price or an entry point.";
  return lead.judgments!.novelty!=null&&lead.judgments!.novelty!<.6 ? "This appears to be follow-up coverage rather than a new development." : "";
}

/** Question-aware prose stays grounded in the saved observations; evidence remains separately inspectable. */
export function composeResearchAnswer(input: ResearchModelInput, now=Date.now()): ResearchAnswer|null {
  const usable=input.evidence.filter(item=>fresh(item,now)&&citable(item)&&judgmentStrength(item)>0)
    .sort((a,b)=>judgmentStrength(b)-judgmentStrength(a)||Date.parse(b.observed_at)-Date.parse(a.observed_at)||a.id.localeCompare(b.id));
  if(!usable.length) return null;
  const requested=input.assets.flatMap(asset=>asset&&typeof asset==="object"&&"beat_id" in asset&&typeof asset.beat_id==="string"?[asset.beat_id]:[]);
  const scope=requested.length?[...new Set(requested)]:[usable[0]!.beat_id];
  const leads=scope.flatMap(id=>{const report=usable.find(item=>item.beat_id===id);return report?[report]:[];}).slice(0,3);
  if(!leads.length) return null;
  const lead=leads[0]!, comparison=scope.length>1;
  const historical=/\b(yesterday|last (?:week|month|year)|historical|in 20\d\d)\b/i.test(input.question);
  const explanation=comparison ? "These reports do not establish which asset is stronger or riskier; that needs comparable financial and market evidence." : meaning(lead);
  const driverAlreadyExplained=input.intent==="drivers" && /caus(?:e|ed)/i.test(explanation) && input.evidence.some(e=>e.kind==="measurement"&&/^(quote:|venue-quote:|market:)/.test(e.id)&&fresh(e,now));
  const limit=driverAlreadyExplained?"":comparison ? leads.length<scope.length?"Some requested assets have no fresh judged reporting, so the comparison is incomplete.":"" : questionLimit(input,lead,now);
  const opening=comparison ? leads.map(item=>`${labelFor(item,input.assets)}: recent reporting highlights “${headline(item.text,110)}”.`).join(" ")
    : `Recent reporting on ${labelFor(lead,input.assets)} highlights “${headline(lead.text,220)}”.`;
  const answer=historical ? "The available evidence is a recent reporting snapshot, not the historical series needed to answer that question." : [opening,explanation,limit].filter(Boolean).join(" ");
  const reasoning:ResearchAnswer["reasoning"]=leads.filter(item=>item.text.length<=500).map(item=>({kind:"observation",claim:item.text,evidence_ids:[item.id]}));
  reasoning.push({kind:"interpretation",claim:historical?answer:explanation,evidence_ids:leads.map(item=>item.id)});
  const candidate:ResearchAnswer={answer,reasoning,
    unknowns:[comparison?"Whether comparable financial and market evidence supports a relative assessment.":input.intent==="risk"?"The scale of potential downside and whether other material risks are missing.":"How much of the reported development is already reflected in expectations.","Whether later reporting confirms or changes the account."],
    next_checks:[historical?"Use historical prices or issuer records for the requested period.":"Check the next issuer or network update for confirmation."],
  };
  return validateResearchAnswer(candidate,leads);
}

/** No provider call or token is needed to explain stored judgments. */
export async function reasonAboutQuestion(input:ResearchModelInput,_token?:string|null,_request:typeof fetch=fetch,onFailure?:(reason:string)=>void):Promise<ResearchAnswer|null>{
  const answer=composeResearchAnswer(input);if(!answer)onFailure?.("insufficient_evidence");return answer;
}
