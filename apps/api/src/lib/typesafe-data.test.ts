import assert from "node:assert/strict";
import { test } from "node:test";
import app from "../index.js";
import { NewsError } from "./news.js";
import { readTypeSafeData, typeSafeCursor } from "./typesafe-data.js";
import { evaluateTypeSafe, typeSafeAssetIds } from "./typesafe.js";
import { SEED_BEATS } from "@rarebird/contracts";
import type { TypeSafeUsageLedger } from "./typesafe-usage.js";
test("TypeSafe data validates cursors/assets before storage and fails closed on outage", async () => {
  assert.equal(typeSafeCursor(),null);
  for(const cursor of ['bad$','e30',Buffer.from(JSON.stringify({at:'bad',id:'a_fake'})).toString('base64url')]) assert.throws(() => typeSafeCursor(cursor), NewsError);
  for(const params of [{limit:21},{beat_id:'AAPL'},{before:'bad$'},{extra:'secret'}]) await assert.rejects(readTypeSafeData(params),NewsError);
  const broken = (() => {throw new Error('private connection detail');}) as never;
  const result = await readTypeSafeData({},broken);
  assert.equal(result.status,'unavailable'); assert.deepEqual(result.records,[]); assert.deepEqual(result.pagination,{has_more:false,next_before:null});
  const response = await app.request('/v2/typesafe-data?beat_id=AAPL');
  assert.equal(response.status,400); assert.equal(response.headers.get('cache-control'),'no-store');
});
test("adapter captures the actual public JSON and every validated answer, never auth headers or provider error text", async () => {
  const old = process.env.TYPESAFE_API_KEY; process.env.TYPESAFE_API_KEY='fixture-private-key';
  const apple = SEED_BEATS.find(a=>a.ticker==='AAPL')!.beat_id;
  const input = {model:'jev-test',state:{reports:[{beat_id:apple,title:'A public original'}]},questions:{q:{type:'noul' as const,instructions:'Identity?',criteria:{true:'Yes',false:'No'}}}};
  const output = {model:'jev-1.14.0',answers:{q:{type:'noul',noul:0}},usage:{input_tokens:10,output_tokens:1}};
  const starts: Parameters<TypeSafeUsageLedger['start']>[0][] = [], completions: Parameters<TypeSafeUsageLedger['complete']>[1][] = [];
  const ledger: TypeSafeUsageLedger = {start: async value=>{starts.push(value);},complete:async (_,value)=>{completions.push(value);}};
  try {
    assert.deepEqual(typeSafeAssetIds(input.state),[apple]);
    await evaluateTypeSafe(input,async (_,init)=>{assert.equal(starts.length,1,'durable input precedes HTTP');assert.deepEqual(JSON.parse(String(init?.body)),starts[0]!.request!.input);return Response.json(output,{headers:{'x-request-id':'provider-id'}});},{ledger,scope:'events',group_id:'batch-id',asset_ids:[apple]});
    assert.deepEqual(starts[0]!.request!.asset_ids,[apple]); assert.equal(starts[0]!.request!.group_id,'batch-id');
    assert.deepEqual(completions[0],{status:'succeeded',model:output.model,...output.usage,output,request_id:'provider-id'});
    await assert.rejects(evaluateTypeSafe(input,async ()=>new Response('private provider error fixture-private-key',{status:500}),{ledger}),NewsError);
    assert.equal(completions[1]!.status,'failed');
    assert.doesNotMatch(JSON.stringify({starts,completions}),/fixture-private-key|private provider error|Authorization/);
    const pairOnly={...input,state:{reports:[{title:'No embedded asset ID'}]}};
    await evaluateTypeSafe(pairOnly,async ()=>Response.json(output),{ledger,scope:'events',asset_ids:[apple]});
    assert.deepEqual(starts[2]!.request!.asset_ids,[apple],'pair-only calls retain candidate scope from their worker context');
  } finally { if(old===undefined) delete process.env.TYPESAFE_API_KEY; else process.env.TYPESAFE_API_KEY=old; }
});
