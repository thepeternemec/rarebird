import assert from "node:assert/strict";
import { test } from "node:test";
import { requestsResearchEvidence, type ResearchResponse } from "@rarebird/contracts";
import { researchAnswerText } from "./research-presentation.js";
import { scoredResearchEvidence } from "./research-context.js";
import { SEED_BEATS, type EventFlowResponse } from "@rarebird/contracts";
const result = {question:"What is happening with Apple?",answer:{answer:"Apple's demand outlook is improving, though the market response remains uncertain.",reasoning:[{evidence_ids:["a"]}]},evidence:[{id:"a",text:"Apple reports stronger demand",source:"Example publisher",url:"https://example.com/apple",observed_at:"2026-12-03T10:00:00Z",freshness:"fresh"}]} as ResearchResponse;
test("MCP leads with prose and supplies sources only when requested",()=>{
 assert.equal(researchAnswerText(result),result.answer!.answer);
 assert.doesNotMatch(researchAnswerText(result),/publisher|https:|probability/);
 const detail=researchAnswerText({...result,question:"Explain Apple and include sources"});assert.match(detail,/Example publisher/);assert.match(detail,/https:\/\/example.com\/apple/);
 for(const q of ["Explain Apple without sources","No evidence please","Do not include citations"])assert.equal(requestsResearchEvidence(q),false);
 assert.equal(requestsResearchEvidence("What is the evidence for that?"),true);
});
test("writing context preserves exact accepted TypeSafe judgments and excludes wrong, rejected or old identities",()=>{
 const asset=SEED_BEATS.find(a=>a.ticker==="AAPL")!,now=Date.now();
 const topic={beat_id:asset.beat_id,status:"scored",identity_probability:.98,relevance_probability:.9,novelty_probability:.7,materiality_probability:.8,positive_development_probability:.9,negative_development_probability:.1,model:"jev",scored_at:new Date(now-1000).toISOString()};
 const report={report_id:"r1",title:"Apple reports stronger demand",published_at:new Date(now-2000).toISOString(),source:"Issuer",url:"https://example.com",topics:[topic]};
 const flow={events:[{reports:[report,{...report,report_id:"r2"},{...report,report_id:"r3",title:"A fruit recipe",topics:[{...topic,identity_probability:.1}]},{...report,title:"Future report",published_at:new Date(now+10000).toISOString()},{...report,title:"Old report",published_at:new Date(now-86400001).toISOString()},{...report,title:"Different asset",topics:[{...topic,beat_id:"wrong"}]}]}]} as unknown as EventFlowResponse;
 const selected=scoredResearchEvidence(asset,flow,now);assert.equal(selected.length,1);assert.equal(selected[0]!.text,report.title);assert.equal(selected[0]!.judgments?.favorable,.9);assert.equal(selected[0]!.judgments?.adverse,.1);
});
