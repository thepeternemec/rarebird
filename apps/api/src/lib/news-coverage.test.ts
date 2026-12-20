import assert from "node:assert/strict";
import { test } from "node:test";
import { AttentionAssessmentFeedResponseSchema, SEED_BEATS } from "@rarebird/contracts";
import { emptyMemory, iso, MemorySchema, type Memory } from "./memory.js";
import { attentionFor, feedFor } from "./read-model.js";
import { makeReport } from "./providers.js";
import { snapshotStatus } from "./status.js";
import { attentionCandidates } from "./refresh.js";

const now = Date.parse("2026-12-19T17:20:30Z");
const sol = SEED_BEATS.find(b => b.asset==="crypto" && b.ticker==="SOL")!;
function healthy(): Memory {
  const memory=emptyMemory();
  memory.generated_at=iso(now);
  Object.assign(memory.coverage,{scoring:"ready",news_sources:17,news_requests:17,notes:[]});
  const report=makeReport("Solana validators approve emergency network upgrade", "https://example.org/upgrade", "Network News", iso(now-70_000),now-10_000,[sol.beat_id])!;
  report.candidates=[sol.beat_id];
  report.scores[sol.beat_id]={identity:.98,relevance:.91,novelty:.83,materiality:.81,favorable:.3,adverse:.2,
    model:"jev-fixture",request_hash:"test-hash",scored_at:iso(now-1000),sequence:1};
  memory.reports=[report];
  return memory;
}
const attention=(m: Memory,at=now)=>AttentionAssessmentFeedResponseSchema.parse(attentionFor(m,{},at));
test("six newer routine headlines cannot displace a verified active development", () => {
  const m = healthy(), original = m.reports[0]!, id = sol.beat_id;
  original.published_at = iso(now - 9 * 60_000);
  original.pairings = { [id]: { venues: ["polymarket"], observed_at: iso(now), valid_until: iso(now + 60_000) } };
  for (let i = 0; i < 6; i++) {
    const copy = makeReport("Solana routine validator bulletin " + i, "https://example.org/" + i, "Network News",
      iso(now - (i + 1) * 60_000), now - 10_000, [id])!;
    copy.scores[id] = { ...original.scores[id]!, novelty: .45, sequence: i + 2 };
    m.reports.push(copy);
  }
  const news = attentionCandidates(m, now).find(row => row.beat_id === id)!.news;
  assert.equal(news.length, 6);
  assert.equal(news.at(-1)?.report_id, original.id);
  const lead = attention(m).news_discoveries![0]!;
  assert.equal(lead.report.report_id, original.id);
  assert.deepEqual(lead.development?.pairing?.venues, ["polymarket"]);
  assert.equal(attention(m, now + 60_000).news_discoveries![0]?.development?.pairing, undefined);
});

test("a complete batch reports its real scope and a development without a price or combined judgment",()=>{
  const m=healthy(), r=attention(m);
  assert.equal(r.news_discoveries?.[0]?.development?.phase,"developing");
  assert.equal(r.ranking.length,0);
  assert.equal(r.status,"ready");
  assert.equal(r.coverage.truncated,false);
  assert.equal(r.coverage.news_requests,17);
  assert.equal(r.coverage.news_succeeded,17);
  assert.equal(r.coverage.pending_mappings,0);
  assert.equal(feedFor(m,sol.beat_id,now).status,"ready");
  assert.equal(MemorySchema.parse(m).coverage.news_requests,17);
});

test("collector gaps, missing telemetry, disabled scoring, stale snapshots and real omissions stay explicit",()=>{
  const m=healthy();
  m.coverage.news_sources=16;
  assert.equal(attention(m).status,"partial");
  assert.equal(attention(m).coverage.news_succeeded,16);
  assert.equal(attention(m).coverage.truncated,false);
  assert.equal(feedFor(m,sol.beat_id,now).status,"partial");
  assert.equal(snapshotStatus(m,now).news_requests,17);
  m.coverage.news_sources=17;
  assert.equal(attention(m,now+720_000).coverage.worker_status,"stale");
  assert.equal(attention(m,now+720_000).status,"partial");
  m.coverage.scoring="disabled";
  assert.equal(attention(m).status,"partial");
  m.coverage.scoring="ready";
  delete m.coverage.news_requests;
  assert.equal(attention(m).status,"partial");
  assert.equal(attention(emptyMemory()).status,"unavailable");
});

test("a repeated headline is not an outstanding judgment and a real backlog is separate from result limits",()=>{
  const m=healthy();
  m.reports.push({...m.reports[0]!,id:"copy",scores:{}});
  assert.equal(attention(m).coverage.pending_mappings,0);
  m.reports.push({...m.reports[0]!,id:"new",title:"Solana releases new validator client",scores:{}});
  m.coverage.scoring="partial";
  assert.equal(attention(m).coverage.pending_mappings,1);
  assert.equal(attention(m).coverage.truncated,false);
  assert.equal(attention(m).status,"partial");
  const eth=SEED_BEATS.find(b=>b.ticker==="ETH" && b.asset==="crypto")!;
  m.reports.push({...m.reports[0]!,id:"eth",title:"Ethereum developers approve new fork",candidates:[eth.beat_id],
    scores:{[eth.beat_id]:m.reports[0]!.scores[sol.beat_id]!}});
  assert.equal(attentionFor(m,{limit:1},now).coverage.truncated,true);
  assert.equal(attentionFor(m,{beat_id:eth.beat_id},now).coverage.pending_mappings,0);
  assert.equal(attentionFor(m,{beat_id:eth.beat_id},now).coverage.truncated,false);
});
