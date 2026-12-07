import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
test("scheduled stock scans fit inside the 90-second freshness window",()=>{
  const config=JSON.parse(readFileSync(new URL("../vercel.json",import.meta.url),"utf8"));
  const stock=config.crons.filter(cron=>cron.path==="/api/cron/stock-screener");
  assert.equal(stock.length,1);
  assert.equal(stock[0].schedule,"* * * * *","a two-minute schedule guarantees a stale gap under the unchanged 90-second read limit");
});
