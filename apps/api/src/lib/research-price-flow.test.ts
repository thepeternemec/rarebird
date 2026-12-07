import assert from "node:assert/strict";
import { test } from "node:test";
import { SEED_BEATS, type ResearchEvidence } from "@rarebird/contracts";
import { researchQuestion } from "./research.js";
import { researchAnswerText } from "./research-presentation.js";
const nvda = SEED_BEATS.find(asset => asset.ticker === "NVDA")!;
const report = (): ResearchEvidence => ({ id: "news:"+nvda.beat_id, beat_id:nvda.beat_id, kind:"report", text:"Unrelated headline that must never answer a price request", source:"Fixture",url:"https://example.test/news",observed_at:new Date().toISOString(),freshness:"fresh" });
const quote = (): ResearchEvidence => ({ ...report(), id:"quote:"+nvda.beat_id,kind:"measurement",text:"NVIDIA reference price: USD 130.775; trade.",observed_at:new Date(Date.now()-1000).toISOString() });
const forbidden = async (): Promise<never> => { throw new Error("price questions must not read assessments or pilot intelligence"); };

test("stock-price wording takes the same direct market path and never a news explanation", async () => {
  for (const question of ["What is NVDA’s current price?", "Give me NVDA's current stock price.", "How much is NVDA trading at right now?"]) {
    let reads=0;
    const result=await researchQuestion({question},null,forbidden,{assessmentRead:forbidden,quoteRead:async asset=>{reads++;assert.equal(asset.beat_id,nvda.beat_id);return [quote()];}});
    assert.equal(reads,1);assert.equal(result.method,"measured");assert.equal(result.status,"ready");
    assert.match(researchAnswerText(result),/USD 130.775/);
    assert.ok(!result.flow.some(step=>/news|Reason|persisted asset assessments/.test(step.step)));
    assert.equal(result.assets[0]?.reports_scanned,0);
  }
});
test("missing, stale, failed and tokenized-only stock quotes give an explicit unavailable answer",async()=>{
  const stale={...quote(),observed_at:new Date(Date.now()-700000).toISOString(),freshness:"stale" as const};
  const venue={...quote(),id:"venue-quote:"+nvda.beat_id};
  const reads=[async()=>[],async()=>[stale,report()],async()=>[venue],async()=>{throw new Error("provider unavailable");}];
  for(const quoteRead of reads){
    const result=await researchQuestion({question:"Give me NVDA's current stock price."},null,forbidden,{assessmentRead:forbidden,quoteRead});
    assert.equal(result.status,"unavailable");assert.equal(result.answer,null);assert.equal(result.method,"evidence_only");
    assert.match(researchAnswerText(result),/Current price unavailable for NVIDIA \(NVDA\)/);
    assert.doesNotMatch(researchAnswerText(result),/Unrelated headline/);
    assert.notEqual(result.assets[0]?.market_status,"fresh");
  }
});
test("multi-stock price requests retain a partial quote and name the missing asset",async()=>{
  const result=await researchQuestion({question:"Show current stock prices for Apple and NVIDIA"},null,forbidden,{assessmentRead:forbidden,quoteRead:async asset=>asset.beat_id===nvda.beat_id?[quote()]:[]});
  assert.equal(result.status,"partial");assert.equal(result.method,"measured");
  assert.match(researchAnswerText(result),/USD 130.775/);assert.match(researchAnswerText(result),/No current identified reference quote is available for Apple/);
});
