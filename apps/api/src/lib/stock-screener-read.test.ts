import assert from "node:assert/strict";
import { test } from "node:test";
import { STOCK_SCREENER_UNIVERSE } from "@rarebird/contracts";
import type { Sql } from "@rarebird/db";
import { readStockScreener } from "./stock-screener-store.js";

test("screener reports real coverage and keeps stale scans distinct from provider failures",async()=>{
  const saved={...process.env};Object.assign(process.env,{ALPACA_API_KEY:"test",ALPACA_SECRET_KEY:"test",RAREBIRD_STOCK_FEED:"iex"});
  const at=Date.parse("2026-12-07T16:00:00Z"),iso=(time:number)=>new Date(time).toISOString();
  let heartbeat=at,lastError:string|null=null;
  const coverage=STOCK_SCREENER_UNIVERSE.map(stock=>({...stock,state:stock.symbol==="NVDA"?"quiet":"data_hold",reason_code:stock.symbol==="NVDA"?"quiet":"missing_quote",reason:"Fixture coverage",metrics:null,baseline:null}));
  const sql={unsafe:async(query:string)=>{
    assert.match(query,/^(?:select|with)/i,"public screener reads must never collect or mutate");
    if(query.includes("select snapshot,last_error,last_scan_at"))return[{snapshot:{at:iso(at),mode:"scheduled",session_open:true,coverage},last_error:lastError,last_scan_at:iso(heartbeat)}];
    return[];
  }} as unknown as Sql;
  try{
    const first=await readStockScreener({limit:1},{sql,now:at+60000});
    assert.equal(first.status,"monitoring");assert.match(first.message,/Screening 1 of 1528/);
    assert.equal(first.coverage_counts?.screened,1);assert.equal(first.coverage_counts?.held,1527);
    const stale=await readStockScreener({limit:1},{sql,now:at+90001});
    assert.equal(stale.status,"data_hold");assert.match(stale.message,/scan is stale/);
    assert.equal(stale.coverage_counts?.screened,0);assert.equal(stale.coverage_counts?.held,1528);
    heartbeat=at+60000;
    const refreshed=await readStockScreener({limit:1},{sql,now:at+119999});
    assert.equal(refreshed.status,"monitoring","minute heartbeats remain fresh without changing the coverage payload clock");
    lastError="stock_feed_not_entitled";
    const failed=await readStockScreener({limit:1},{sql,now:at+120000});
    assert.equal(failed.status,"data_hold");assert.match(failed.message,/current market data is unavailable/);
    assert.ok(failed.coverage.every(row=>row.reason_code==="source_error"));
  }finally{process.env=saved;}
});
