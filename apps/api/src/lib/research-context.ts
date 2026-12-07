import type { Beat, EventFlowResponse, ResearchEvidence } from "@rarebird/contracts";
import { readEventFlow } from "./event-flow-store.js";
import { cryptoMarkets } from "./market.js";
import { researchStockQuotes } from "./stock-research-quotes.js";

/** Only exact, accepted mappings enter a writing prompt. Original headlines and nullable judgments remain intact. */
export function scoredResearchEvidence(asset: Beat, flow: EventFlowResponse, now = Date.now()): ResearchEvidence[] {
  const seen = new Set<string>(), kept = new Set<string>();
  const pairs = flow.events.flatMap(event => event.relationships ?? []);
  return flow.events.flatMap(event => event.reports).flatMap(report => {
    const topic = report.topics.find(t => t.beat_id === asset.beat_id && t.status === "scored" && (t.identity_probability ?? 0) >= .9 && (t.relevance_probability ?? 0) >= .65);
    const at = Date.parse(report.published_at ?? "");
    const key = report.title.trim().toLowerCase().replace(/\s+/g," ");
    if (!topic || !Number.isFinite(at) || at > now || now-at>86400000 || seen.has(key)) return [];
    if (pairs.some(p => p.status === "scored" && (p.duplicate_probability ?? 0) >= .9 && ((p.left_report_id === report.report_id && kept.has(p.right_report_id)) || (p.right_report_id === report.report_id && kept.has(p.left_report_id))))) return [];
    seen.add(key); kept.add(report.report_id);
    return [{ id: "typesafe:" + asset.beat_id + ":" + report.report_id, beat_id: asset.beat_id, kind: "report" as const,
      text: report.title, source: report.source, url: report.url, observed_at: report.published_at!, freshness: "fresh" as const,
      judgments: { identity: topic.identity_probability, relevance: topic.relevance_probability, novelty: topic.novelty_probability,
        materiality: topic.materiality_probability, favorable: topic.positive_development_probability ?? null, adverse: topic.negative_development_probability ?? null,
        model: topic.model, scored_at: topic.scored_at },
    }];
  }).slice(0,8);
}

/** Exact-asset price adapters only: a quote request never reads news or invokes inference. */
export async function readQuestionMarketEvidence(asset: Beat): Promise<ResearchEvidence[]> {
  const data = await (asset.asset === "crypto" ? cryptoMarkets({noStale:true})
    : !asset.asset || asset.asset === "equity" || asset.asset === "etf" ? researchStockQuotes([asset.beat_id]) : Promise.resolve(null));
  const evidence: ResearchEvidence[] = [];
  if (data) {
    if ("prices" in data) {
      const p=data.prices?.[asset.beat_id];
      if(p?.symbol===asset.ticker) evidence.push({id:"quote:"+asset.beat_id,beat_id:asset.beat_id,kind:"measurement",
        text:`${asset.label} reference price: USD ${p.price}; ${p.kind.replaceAll("_"," ")}${p.change_percent===null?"":`; change versus prior close: ${p.change_percent}%`}.`,
        source:`Alpaca ${data.feed}`,url:"https://alpaca.markets/data",observed_at:p.observed_at,
        freshness: Date.now()-Date.parse(p.observed_at)>=0&&Date.now()-Date.parse(p.observed_at)<600000?"fresh":"stale"});
    } else if ("data" in data) {
      const matches=data.data.assets.filter(p=>p.symbol.toLowerCase()===asset.ticker.toLowerCase()&&p.name.toLowerCase()===asset.label.toLowerCase());
      const p=matches.length===1?matches[0]:undefined;
      if(p&&p.price_usd!==null&&p.observed_at) evidence.push({id:"quote:"+asset.beat_id,beat_id:asset.beat_id,kind:"measurement",
        text:`${asset.label} reference price: USD ${p.price_usd}${p.change_1h===null?"":`; one-hour change: ${p.change_1h*100}%`}${p.change_24h===null?"":`; rolling 24-hour change: ${p.change_24h*100}%`}.`,
        source:data.source,url:data.source_url,observed_at:p.observed_at,
        freshness:data.freshness.status==="fresh"&&Date.now()-Date.parse(p.observed_at)>=0&&Date.now()-Date.parse(p.observed_at)<600000?"fresh":"stale"});
    }
  }
  return evidence;
}

/** Existing adapters only; no model call. Market reads and stored judgments may fail independently. */
export async function readQuestionContext(asset: Beat) {
  const [scores, market] = await Promise.allSettled([
    readEventFlow({beat_id:asset.beat_id,limit:20}),
    readQuestionMarketEvidence(asset),
  ]);
  const evidence: ResearchEvidence[] = scores.status === "fulfilled" ? scoredResearchEvidence(asset,scores.value) : [];
  if (market.status === "fulfilled") evidence.push(...market.value);
  const rejected = scores.status === "fulfilled" ? scores.value.events.flatMap(e => e.reports).filter(r => r.topics.some(t => t.beat_id === asset.beat_id && t.status === "scored" && ((t.identity_probability ?? 0) < .9 || (t.relevance_probability ?? 0) < .65))).map(r => r.title.trim().toLowerCase()) : [];
  return {evidence,rejected,scoring: scores.status === "fulfilled" ? scores.value.status : "unavailable"};
}
