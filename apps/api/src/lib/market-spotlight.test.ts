import assert from "node:assert/strict";
import { test } from "node:test";
import { SEED_BEATS, MarketSpotlightResponseSchema, type StockAttentionResponse } from "@rarebird/contracts";
import { aggregateStockAttention, type AttentionMapping } from "./stock-attention.js";
import { marketSpotlight, type MoveObservation } from "./market-spotlight.js";
import { readMarketSpotlight } from "./market-spotlight-store.js";
const now=Date.parse('2026-12-03T15:00:00Z'),at=new Date(now).toISOString();
const apple=SEED_BEATS.find(a=>a.ticker==='AAPL')!, nvda=SEED_BEATS.find(a=>a.ticker==='NVDA')!;
const context={feed_rows:1,feed_rows_ahead_of_cursor:0,worker_status:'idle',worker_last_success_at:at,pending_comparisons:0,failed_comparisons:0,truncated:false};
const mapping=(id:string,extra:Partial<AttentionMapping>={}):AttentionMapping=>({beat_id:apple.beat_id,report_id:id,title:'Apple reports a concrete new development '+id,url:'https://example.com/'+id,source:'Wire',published_at:at,status:'scored',p1:1,p2:1,novelty_probability:1,materiality_probability:1,model:'fixture',request_hash:'hash-'+id,scored_at:at,...extra});
const news=(rows:AttentionMapping[]=[])=>aggregateStockAttention(rows,[],context,now,50,'equity',24);
const move=(id=apple.beat_id,change=1):MoveObservation=>({beat_id:id,ticker:id===apple.beat_id?'AAPL':'NVDA',label:'Fixture',price_usd:100,observed_at:at,source:'Fixture',source_url:'https://example.com/market',short_change_percent:change,context_change_percent:-2,context_observed_at:at});
test('gainers and losers are symmetric, price-only moves remain visible, and all values satisfy contract',()=>{
 const result=marketSpotlight([move(),move(nvda.beat_id,-1)],news(),'test scope',0,now);
 MarketSpotlightResponseSchema.parse(result);assert.equal(result.gainers.length,1);assert.equal(result.losers.length,1);
 assert.equal(result.gainers[0]!.score,result.losers[0]!.score);assert.equal(result.gainers[0]!.news_score,null);
 assert.equal(result.gainers[0]!.interpretation,'unexplained_move');assert.equal(result.primary_horizon,'5m');
 assert.equal(result.gainers[0]!.context_horizon,'prior_close');assert.equal(result.gainers[0]!.context_change_percent,-2);
});
test('favorable/adverse context adds bounded support without manufacturing a move or mixing originals',()=>{
 const favorable=news([mapping('up',{positive_development_probability:.9,negative_development_probability:.1})]);
 const adverse=news([mapping('down',{positive_development_probability:.1,negative_development_probability:.9})]);
 const base=marketSpotlight([move()],news(),'scope',0,now).gainers[0]!;
 const up=marketSpotlight([move()],favorable,'scope',0,now).gainers[0]!;
 const down=marketSpotlight([move()],adverse,'scope',0,now).gainers[0]!;
 assert.ok(up.score>down.score&&down.score>base.score);assert.equal(up.change_percent,base.change_percent);
 const mixed=news([mapping('strong'),mapping('weak',{novelty_probability:.1,positive_development_probability:1,negative_development_probability:0})]);
 const row=marketSpotlight([move()],mixed,'scope',0,now).gainers[0]!;
 assert.equal(row.directional_support,null,'unknown strongest-report direction cannot borrow a weaker report answer');
 assert.equal(marketSpotlight([],favorable,'scope',0,now).gainers.length,0);
});
test('24h news retention uses gradual materiality-sensitive decay, original publication time and duplicate suppression',()=>{
 const old=mapping('material',{published_at:new Date(now-18*3600000).toISOString()});
 const result=news([old,{...old,report_id:'copy'},mapping('routine',{materiality_probability:.1,novelty_probability:.1,published_at:new Date(now-3600000).toISOString()})]);
 assert.equal(result.method,'asset-attention-v2');assert.equal(result.window.hours,24);assert.equal(result.ranking[0]!.suppressed_reports,1);
 assert.equal(result.ranking[0]!.evidence[0]!.url,old.url);assert.ok(result.ranking[0]!.score>30);
 assert.equal(news([mapping('ancient',{published_at:new Date(now-86400001).toISOString()})]).ranking.length,0);
});
test('stale/future/invalid observations cannot create movers; one horizon per ranked universe',()=>{
 const result=marketSpotlight([move(),{...move(nvda.beat_id,5),short_change_percent:null}, {...move('stale',100),observed_at:new Date(now-90001).toISOString()},{...move('future',100),observed_at:new Date(now+1).toISOString()}],news(),'scope',0,now);
 assert.equal(result.gainers.length,1);assert.equal(result.coverage.stale_or_invalid,2);assert.equal(result.primary_horizon,'5m');
 const daily=marketSpotlight([{...move(),short_change_percent:null}],news(),'scope',0,now);
 assert.equal(daily.primary_horizon,'prior_close');assert.equal(daily.losers[0]!.change_percent,-2);
 assert.equal(marketSpotlight([move(apple.beat_id,0)],news(),'scope',0,now).gainers.length,0);
});
test('reporting after the measured endpoint cannot explain the move; missing outputs stay null',()=>{
 const rows=news([mapping('later')]);const result=marketSpotlight([{...move(),observed_at:new Date(now-60000).toISOString()}],rows,'scope',0,now);
 assert.equal(result.gainers[0]!.news_score,null);assert.equal(result.gainers[0]!.directional_support,null);
});
test('market outages retain news and invalid queries never reach sources',async()=>{
 let calls=0;
 await assert.rejects(readMarketSpotlight({asset:'all'},{attention:async()=>{calls++;return news();}}));assert.equal(calls,0);
 const result=await readMarketSpotlight({asset:'equity'},{attention:async()=>news([mapping('kept')]),stocks:async()=>{throw new Error('test outage');}},now);
 assert.equal(result.status,'partial');assert.equal(result.news_watch.length,1);assert.deepEqual(result.gainers,[]);
});

test('one asset appears once and stale daily context cannot be presented beside a fresh move',()=>{
 const result=marketSpotlight([{...move(),observed_at:new Date(now-30000).toISOString()}, {...move(),context_observed_at:new Date(now-180001).toISOString()}],news(),'scope',0,now);
 assert.equal(result.gainers.length,1);assert.equal(result.gainers[0]!.context_change_percent,null);
 const missing=marketSpotlight([{...move(),short_change_percent:null,context_observed_at:new Date(now-180001).toISOString()}],news(),'scope',0,now);
 assert.deepEqual(missing.gainers,[]);assert.deepEqual(missing.losers,[]);
});

test('snapshot validity cannot outlive a returned quote freshness deadline',()=>{
 const result=marketSpotlight([{...move(),observed_at:new Date(now-89000).toISOString()}],news(),'scope',0,now);
 assert.equal(result.valid_until,new Date(now+1000).toISOString());
 assert.equal(marketSpotlight([{...move(),observed_at:new Date(now-90000).toISOString()}],news(),'scope',0,now).gainers.length,0);
});

test('price observation and return endpoint remain distinct; either stale clock invalidates a current mover',()=>{
 const o={...move(),price_kind:'midpoint' as const,price_observed_at:new Date(now-30000).toISOString()};
 const result=marketSpotlight([o],news(),'scope',0,now);
 assert.equal(result.gainers[0]!.price_observed_at,o.price_observed_at);assert.equal(result.gainers[0]!.observed_at,at);
 assert.equal(marketSpotlight([{...o,price_observed_at:new Date(now-90001).toISOString()}],news(),'scope',0,now).gainers.length,0);
});
