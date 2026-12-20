import assert from "node:assert/strict";
import test from "node:test";
import { SEED_BEATS } from "@rarebird/contracts";
import { emptyMemory, MemorySchema, pruneMemory } from "./memory.js";
import { newsWindow } from "./news-window.js";
import { collectPolymarketPairs } from "./polymarket-pairs.js";

const start = Date.parse("2026-12-19T20:00:00Z"), minute = 60_000;
const btc = SEED_BEATS.find(b => b.asset === "crypto" && b.ticker === "BTC")!.beat_id;
const condition = "0x" + "1".repeat(64), token = "1".repeat(76);
const contract = {
  question: "Will the price of Bitcoin be above $46,000 on December 20?",
  description: 'This market will resolve to "Yes" if the Binance 1 minute candle for BTC/USDT closing at 12:00 in the ET timezone (noon) on the date specified in the title has a final "Close" price higher than the price specified in the title. Otherwise, this market will resolve to "No".',
  resolutionSource: "https://www.binance.com/en/trade/BTC_USDT", endDate: "2026-12-20T17:00:00Z",
  conditionId: condition, active: true, closed: false, archived: false, acceptingOrders: true, negRisk: false, enableOrderBook: true,
  version: "v2", positionIds: [token, "2".repeat(76)], outcomes: '["Yes","No"]', bestBid: .49, bestAsk: .51, oneHourPriceChange: .8,
};
function setup() {
  const memory = emptyMemory(), calls: string[] = [];
  let now = start;
  const run = async (mins: number, mid = 50, overrides = {}, rules = {}, fail: boolean | "catalog" = false) => {
    now = start + minute * mins;
    const fetcher: typeof fetch = async (url, init) => {
      const u = new URL(String(url));
      calls.push(u.pathname);
      if (u.pathname === "/events") {
        if (fail === "catalog") return new Response(null, {status:429});
        assert.equal(u.searchParams.getAll("slug").length, 3);
        return Response.json([{active: true, closed: false, archived: false, slug:"bitcoin-above-on-december-20-2026", markets:[{...contract,...rules}]}]);
      }
      assert.equal(u.pathname, "/books");
      assert.equal(init?.method, "POST");
      const entries = JSON.parse(String(init.body));
      assert.equal(entries.length, 1);
      if (fail) return new Response(null, {status:429});
      return Response.json([{market:condition,asset_id:entries[0].token_id,timestamp:String(now),neg_risk:false,
        bids:[{price:".25",size:"200"},{price:String((mid-1)/100),size:"120"}],
        asks:[{price:"0.9",size:"200"},{price:String((mid+1)/100),size:"125"}], ...overrides}]);
    };
    (memory.samples[btc] ??= []).push([now,46000]);
    memory.polymarket = await collectPolymarketPairs(memory.polymarket, () => now, fetcher);
    MemorySchema.parse(memory);
  };
  const read = (mins = 5) => newsWindow(memory, now)(btc, new Date(start + mins * minute).toISOString());
  return { run, read, memory, calls };
}

test("one catalog read plus one batch per tick, independent dated odds and reversal detection", async () => {
  const {run,read,memory,calls} = setup();
  await run(0); assert.equal(read(), "unknown");
  await run(10,51); assert.equal(read(),"paired");
  assert.deepEqual(calls,["/events","/books","/books"]);
  const notes: string[] = [];
  newsWindow(memory, start + 10 * minute, { onCoverage: n => notes.push(n) });
  assert.match(notes.join(" "), /Two price-aligned samples BTC/);
  const samples = memory.samples[btc]!;
  memory.samples[btc] = samples.map(([t,p]) => [t-61_000,p]);
  assert.equal(read(),"price_only");
  memory.samples[btc] = samples.map(([t,p]) => [t + 20_000, p]);
  assert.equal(read(.1), "unknown", "a price observed after the news cannot form a baseline");
  memory.samples[btc] = samples;
  await run(20,52); assert.equal(read(),"moved");
  await run(30,50); assert.equal(read(),"moved");
  await run(40,50,{}, {},true); assert.equal(read(),"moved","an outage cannot undo a prior measured move");
  assert.equal(pruneMemory(memory,start+24*3600_000).polymarket,undefined);
});

test("wrong, stale, thin, wide and crossed books never certify a quiet market", async () => {
  for (const invalid of [{market:"wrong"},{asset_id:"wrong"},{timestamp:String(start)},{timestamp:String(start+11*minute)},
    {neg_risk:true},{asks:[{price:".51",size:"1"}]},{asks:[{price:"0.59",size:"200"}]},{bids:[{price:"0.7",size:"100"}]}]) {
    const {run,read} = setup(); await run(0); await run(10,50,invalid); assert.equal(read(),"price_only",JSON.stringify(invalid));
  }
  const {run,read,calls} = setup();
  await run(0); await run(10,50,{}, {}, true); await run(20);
  assert.deepEqual(calls,["/events","/books","/books","/books"]);
  assert.equal(read(),"price_only");
});

test("only exact active noon Yes templates enter discovery, and token rotation resets history",async()=>{
  for (const invalid of [{description:"any touch"},{question:"Ethereum above $46,000?"},{closed:true},{acceptingOrders:false},
    {outcomes:'["No","Yes"]'},{positionIds:[token,token]},{endDate:"2026-12-20T16:00:00Z"}]) {
    const {run,calls} = setup(); await run(0,50,{},invalid); assert.deepEqual(calls,["/events"]);
  }
  const {run,read} = setup();
  await run(0); await run(50); await run(60,55,{}, {positionIds:["9".repeat(76),"2".repeat(76)]});
  assert.equal(read(55),"price_only");
});

test("the three books are requested together and matched by outcome, independently of response order", async () => {
  const tokens = [token, "3".repeat(76), "5".repeat(76)];
  const rows = ["Bitcoin", "Ethereum", "Solana"].map((name, i) => {
    const ticker = ["BTC", "ETH", "SOL"][i]!;
    return { active: true, closed: false, archived: false, slug: name.toLowerCase() + "-above-on-december-20-2026",
      markets: [{ ...contract, conditionId: "0x" + String(i + 1).repeat(64), question: contract.question.replace("Bitcoin", name),
        resolutionSource: contract.resolutionSource.replace("BTC", ticker), description: contract.description.replace("BTC", ticker),
        positionIds: [tokens[i], "2".repeat(76)] }] };
  });
  const bids = [".48", ".57", ".31"];
  const books = rows.map((r, i) => ({ asset_id: tokens[i], market: r.markets[0]!.conditionId, timestamp: String(start),
    neg_risk: false, bids: [{ price: bids[i], size: "20" }, { price: String(Number(bids[i]) - .025), size: "100" }],
    asks: [{ price: String(Number(bids[i]) + .02), size: "110" }] }));
  const batches: string[][] = [];
  const fetcher: typeof fetch = async (_url, init) => {
    if (init?.method !== "POST") return Response.json(rows);
    batches.push(JSON.parse(String(init.body)).map((row: {token_id:string}) => row.token_id));
    return Response.json([...books].reverse());
  };
  const block = await collectPolymarketPairs(undefined, () => start, fetcher);
  assert.deepEqual(batches, [tokens]);
  assert.deepEqual(block.tracks.map(t => [t.ticker, Math.round(t.samples[0]!.value)]), [["BTC",49],["ETH",58],["SOL",32]]);
  assert.ok(JSON.stringify(block).length < 4096);
});

test("discovery switches dates before noon Eastern and a failed lookup waits an hour", async () => {
  const slugs: string[] = [];
  const fetcher: typeof fetch = async url => {
    slugs.push(new URL(String(url)).searchParams.get("slug")!);
    return new Response(null, {status:429});
  };
  const summer = Date.parse("2026-07-31T14:46:00Z");
  const empty = await collectPolymarketPairs(undefined, () => summer, fetcher);
  await collectPolymarketPairs(empty, () => summer + 10 * minute, fetcher);
  await collectPolymarketPairs(empty, () => summer + 60 * minute, fetcher);
  assert.deepEqual(slugs, ["bitcoin-above-on-august-1-2026","bitcoin-above-on-august-1-2026"]);
});

test("a failed catalog or rotated strike keeps prior movement only as a veto", async () => {
  for (const fail of [true, false]) {
    const { run, read, calls } = setup();
    await run(0); await run(40,50); await run(50,53);
    assert.equal(read(45), "moved");
    await run(60,50,{}, {positionIds:["9".repeat(76),"2".repeat(76)]}, fail ? "catalog" : false);
    assert.equal(read(45), "moved");
    assert.equal(read(55), "price_only");
    await run(70,50);
    assert.equal(read(45), "moved");
    assert.equal(read(65), fail ? "price_only" : "paired");
    assert.equal(calls.filter(c => c === "/books").length, fail ? 3 : 5);
  }
});
