import assert from "node:assert/strict";
import { test } from "node:test";
import { CORE_ROUTES, NEWS_TOOLS, SEED_BEATS, type Beat } from "@rarebird/contracts";
import app from "../index.js";
import { assetOverview, readAssetQuote, resolveCoreAsset, searchAssets, type AssetQuote } from "./core-tools.js";
import { callNewsTool } from "./news-routes.js";
import { mcpResponse } from "./mcp.js";
import type { usefulNewsPage } from "./useful-news.js";
import type { readAttentionAssessments } from "./attention-assessment-store.js";

const nvda=SEED_BEATS.find(b=>b.ticker==="NVDA")!;
const asJson = async (path:string, init?:RequestInit) => {const response=await app.request(path,init);return {response,data:await response.json() as any};};
test("the public catalog contains exactly five capabilities with matching HTTP operations", async () => {
  const expected=["rarebird_search","rarebird_attention","rarebird_asset","rarebird_feed","rarebird_research"];
  assert.deepEqual(NEWS_TOOLS.map(t=>t.name),expected);
  const {data:root}=await asJson("/");
  assert.deepEqual(root.routes,CORE_ROUTES.map(r=>r.path));
  assert.equal(root.routes.length,5);
  for(const route of CORE_ROUTES) assert.ok(app.routes.some(r=>r.method===route.method&&r.path===route.path));
  const {data:schemas}=await asJson("/v2/tools");
  assert.deepEqual(schemas.tools.map((t:any)=>t.function.name),expected);
});
test("HTTP and MCP search agree, preserve symbol collisions and page the catalog without storage", async () => {
  const direct=searchAssets({query:"SUI"});
  assert.deepEqual(direct.items.slice(0,2).map(b=>b.asset).sort(),["crypto","equity"]);
  const {data:http}=await asJson("/v3/search?query=SUI");
  assert.deepEqual(http,direct);
  assert.deepEqual(await callNewsTool("rarebird_search",{query:"SUI"}),direct);
  const crypto=searchAssets({query:"SUI",asset_type:"crypto"});
  assert.ok(crypto.items.every(b=>b.asset==="crypto"));
  const first=searchAssets({limit:2});const second=searchAssets({limit:2,offset:first.pagination.next_offset});
  assert.equal(first.items.length,2);assert.ok(!second.items.some(b=>first.items.some(a=>a.beat_id===b.beat_id)));
});
test("ambiguous, unknown and multi-asset selectors do no data work and return exact candidates", async () => {
  let reads=0;
  const fail=async()=>{reads++;throw new Error("must not read any provider or storage");};
  const result=await assetOverview({asset:"SUI"},{quote:fail,news:fail,attention:fail});
  assert.equal(result?.status,"needs_clarification");
  assert.equal(reads,0);
  assert.equal(resolveCoreAsset("b_000000000000").issue?.status,"not_found");
  assert.equal(resolveCoreAsset(nvda.beat_id).asset?.ticker,"NVDA");
  const {data:feed}=await asJson("/v3/feed?asset=SUI");assert.equal(feed.status,"needs_clarification");
  const {data:overview}=await asJson("/v3/asset?asset=SUI");assert.equal(overview.status,"needs_clarification");
});
test("asset overview preserves useful news when the quote and attention are unavailable", async () => {
  const news={items:[{id:"original-id",report_id:"r_1",judgments:{identity:.92,relevance:.87,materiality:.56,model:"jev-1.14.0"}}],coverage:{status:"partial"},cursor:"saved"} as Awaited<ReturnType<typeof usefulNewsPage>>;
  const result=await assetOverview({asset:nvda.beat_id},{quote:async()=>{throw new Error("price provider failed");},news:async()=>news,attention:async()=>{throw new Error("attention storage failed");}});
  assert.ok(result && "quote" in result);
  assert.equal(result.status,"partial");assert.equal(result.quote.price_usd,null);
  assert.equal(result.quote.status,"unavailable");assert.equal(result.news,news);
  assert.equal(result.coverage.attention,"unavailable");
  const quote:AssetQuote={status:"stale",price_usd:120,observed_at:"2026-12-01T10:00:00Z",source:"fixture",source_url:"https://example.com",kind:"daily_close",change_percent:null,change_horizon:"prior_close",coverage:"limited"};
  const stale=await assetOverview({asset:nvda.beat_id},{quote:async()=>quote,news:async()=>news,attention:async()=>({status:"empty",ranking:[],generated_at:new Date().toISOString(),valid_until:new Date(Date.now()+60000).toISOString(),policy:"combined-asset-attention",version:"1",coverage:{candidate_assets:0,evaluated_assets:0,market_assets:0,news_assets:0,excluded_assets:0,truncated:false,worker_status:"idle",worker_last_success_at:null},limitations:[]} satisfies Awaited<ReturnType<typeof readAttentionAssessments>>)});
  assert.ok(stale && "quote" in stale);assert.deepEqual(stale.quote,quote);assert.equal(stale.status,"partial");
});
test("core routes reject conflicting cursor modes, invalid fields and oversized/invalid research requests before data reads", async () => {
  for(const path of ["/v3/feed?asset=SUI&cursor=x&before=y","/v3/search?limit=21","/v3/asset?asset=SUI&extra=1","/v3/attention?asset=all","/v3/feed?asset=", "/v3/search?offset=-1"]){
    const {response,data}=await asJson(path);assert.equal(response.status,400,path);assert.equal(data.error.code,"invalid_request");
  }
  assert.equal((await asJson("/v3/research",{method:"POST",body:"{"})).response.status,400);
  assert.equal((await asJson("/v3/research",{method:"POST",body:JSON.stringify({question:"x".repeat(17000)})})).response.status,413);
});
test("fresh MCP transport discovers five tools, keeps aliases callable and answers research in plain text", async () => {
  const rpc=async(method:string,params:unknown)=>{
    const response=await mcpResponse(new Request("https://www.rarebird.network/api/mcp",{method:"POST",headers:{"Content-Type":"application/json",Accept:"application/json, text/event-stream"},body:JSON.stringify({jsonrpc:"2.0",id:1,method,params})}));
    return (await response.json() as any).result;
  };
  const list=await rpc("tools/list",{});assert.equal(list.tools.length,5);assert.ok(list.tools.every((t:any)=>t.annotations.readOnlyHint));
  const lookup=await rpc("tools/call",{name:"rarebird_search",arguments:{query:"NVDA"}});assert.equal(lookup.structuredContent.items[0].ticker,"NVDA");
  const old=await callNewsTool("newsbeat_topics",{query:"NVDA"}).catch((e:any)=>e);assert.notEqual(old?.code,"unknown_tool");
  const research=await rpc("tools/call",{name:"rarebird_research",arguments:{question:"What happened with SUI?"}});
  assert.equal(research.structuredContent.status,"needs_clarification");assert.ok(!research.content[0].text.startsWith("{"));
});
test("stock overview price retains source/time, labels old measurements stale, and refuses missing/future quotes", async () => {
  const saved={...process.env},previousFetch=globalThis.fetch,now=Date.now();let at=now-1000,available=true;
  Object.assign(process.env,{ALPACA_API_KEY:"fixture",ALPACA_SECRET_KEY:"fixture",RAREBIRD_STOCK_FEED:"iex"});
  globalThis.fetch=(async(input:unknown)=>{
    const url=new URL(String(input));assert.equal(url.origin,"https://data.alpaca.markets");assert.equal(url.pathname,"/v2/stocks/snapshots");
    assert.equal(url.searchParams.get("symbols"),"NVDA");
    return Response.json(available?{NVDA:{latestTrade:{p:127.25,t:new Date(at).toISOString()}}}:{});
  }) as typeof fetch;
  try{
    const fresh=await readAssetQuote(nvda,now);assert.equal(fresh.status,"fresh");assert.equal(fresh.price_usd,127.25);assert.equal(fresh.source,"Alpaca iex");
    at=now-86400000;assert.equal((await readAssetQuote(nvda,now)).status,"stale");
    at=now+1000;assert.equal((await readAssetQuote(nvda,now)).price_usd,null);
    available=false;assert.equal((await readAssetQuote(nvda,now)).status,"unavailable");
  }finally{process.env=saved;globalThis.fetch=previousFetch;}
});
