import assert from "node:assert/strict";
import test from "node:test";
import { collectHyperliquid, hyperliquidWorkspaceSnapshot, parseHyperliquidContexts, privatePairMarks, type HyperliquidMemory } from "./hyperliquid.js";

const start = Date.parse("2026-12-17T21:30:00Z");
const minute = 60_000;
const ids = { XRP: "b_89baae6090f4", DOGE: "b_6ee2e0385140", BNB: "b_c3d265eebc96", ZEC: "b_fbf2cbdbd593" };
const context = (markPx: string) => ({
  markPx, oraclePx: "23", funding: "-0.000003", openInterest: "10000", dayNtlVlm: "12345.6",
});
const privateRows = [["ZEC", "44.1"], ["XRP", "1.345"], ["BNB", "812.3"], ["DOGE", "0.092751"]] as const;
function contexts(rows: readonly (readonly [string, string])[]) {
  return [{ universe: rows.map(([name]) => ({ name })) }, rows.map(([, mark]) => context(mark))] as const;
}

test("the private assets use exact, unique active universe positions and the mark price", () => {
  const parsed = parseHyperliquidContexts(contexts([...privateRows, ["ADA", "99"], ["kDOGE", "40"]]), new Date(start).toISOString());
  assert.deepEqual(Object.fromEntries(parsed!.contexts.map(c => [c.beat_id, c.mark])), {
    [ids.XRP]: "1.345", [ids.DOGE]: "0.092751", [ids.BNB]: "812.3", [ids.ZEC]: "44.1",
  });
  const universe = [{name: "XRP", isDelisted: true}, {name: "XRP"}, {name: "DOGE"}, {name: "DOGE"},
    {name: "BNB", isDelisted: true}, {name: "ZEC"}, {name: "xyz:BNB"}, {name: "doge"}];
  const rejected = parseHyperliquidContexts([{ universe }, universe.map(row => context(row.name === "ZEC" ? "0" : "1"))],
    new Date(start).toISOString());
  assert.deepEqual(rejected?.contexts, []);
});

async function collect(now: number, previous?: HyperliquidMemory, raw: unknown = contexts(privateRows)) {
  const fetcher: typeof fetch = async (_url, init) => {
    const { type } = JSON.parse(String(init?.body));
    if (type === "outcomeMeta") return Response.json({ questions: [], outcomes: [] });
    if (type === "metaAndAssetCtxs") return Response.json(raw);
    throw new Error("unexpected request");
  };
  return collectHyperliquid({ previous, now, dependencies: { clock: () => now, fetcher } });
}

test("a slower outcome catalog cannot shift a mark past a news timestamp", async () => {
  let now = start;
  const fetcher: typeof fetch = async (_url, init) => {
    const { type } = JSON.parse(String(init?.body));
    if (type === "metaAndAssetCtxs") return Response.json(contexts(privateRows));
    if (type !== "outcomeMeta") throw new Error("unexpected request");
    await new Promise<void>(resolve => setImmediate(resolve));
    now += 3000;
    return Response.json({ questions: [], outcomes: [] });
  };
  const block = await collectHyperliquid({ now, dependencies: { clock: () => now, fetcher } });
  assert.equal(privatePairMarks(block, now).get(ids.XRP)?.[0]?.at, start);
});

test("worker marks retain original receipt times and require a matching current context", async () => {
  const first = await collect(start);
  const now = start + 10 * minute;
  const block = await collect(now, first, contexts([["XRP", "1.347"], ["BTC", "46000"]]));
  const read = (at: number) => privatePairMarks(block, at);
  assert.deepEqual(read(now), new Map([
    [ids.XRP, [{ at: start, value: 1.345 }, { at: now, value: 1.347 }]],
    [ids.BNB, [{ at: start, value: 812.3 }]],
    [ids.DOGE, [{ at: start, value: 0.092751 }]],
    [ids.ZEC, [{ at: start, value: 44.1 }]],
  ]));
  assert.equal(read(start - 1).size, 0);
  assert.deepEqual([...read(start + 12 * minute).keys()], [ids.XRP]);
  assert.equal(read(now + 12 * minute).size, 0);
  assert.equal(privatePairMarks(undefined, now).size, 0);
  block.contexts[ids.XRP]!.symbol = "BNB";
  assert.equal(read(now).has(ids.XRP), false);
  block.context_series[ids.BNB]![0]!.mark = "9999";
  assert.equal(read(now).has(ids.BNB), false);
});

test("extra marks do not request books, expose public contexts, or extend the rolling sample window", async () => {
  let block = await collect(start);
  assert.equal(hyperliquidWorkspaceSnapshot(block, start), null);
  for (let i = 1; i <= 8; i++) block = await collect(start + i * 8.5 * minute, block);
  const now = start + 68 * minute;
  assert.equal(block.stats.requests, 2);
  const read = (at: number) => privatePairMarks(block, at).get(ids.DOGE);
  assert.equal(read(now)?.length, 8);
  assert.equal(read(now)?.[0]?.at, start + 8.5 * minute);
  assert.equal(read(now + 10.5 * minute)?.[0]?.at, start + 17 * minute);
  block = await collect(now + 10 * minute, block, null);
  assert.equal(read(now + 10 * minute)?.at(-1)?.at, now);
  assert.equal(read(now + 12 * minute), undefined);
});

test("the two public books and all four public series take priority over extra marks under the 32 KiB cap", async () => {
  const rows = [["BTC", "46020"], ["ETH", "1442"], ["SOL", "55.2"], ["HYPE", "63.4"], ...privateRows] as const;
  const raw = contexts(rows);
  const long = "1." + "2".repeat(78);
  const outcomes = [["BTC", "46000"], ["ETH", "1440"], ["XRP", "1.345"]].map(([ticker, strike], index) => ({
    outcome: 100 + index, name: "Recurring", quoteToken: "USDC", sideSpecs: [{ name: "Yes" }, { name: "No" }],
    description: `class:priceBinary|underlying:${ticker}|expiry:20261218-0930|targetPrice:${strike}|period:1d`,
  }));
  let now = start;
  const fetcher: typeof fetch = async (_url, init) => {
    const { type, coin } = JSON.parse(String(init?.body));
    if (type === "outcomeMeta") return Response.json({ questions: [], outcomes });
    if (type === "metaAndAssetCtxs") return Response.json(raw);
    if (type === "l2Book") return Response.json({ coin, time: now, levels: [
      [{ px: "0.49", sz: "200", n: 1 }], [{ px: "0.51", sz: "200", n: 1 }],
    ] });
    throw new Error("unexpected request");
  };
  let block: HyperliquidMemory | undefined;
  for (let i = 0; i < 8; i++) {
    now = start + i * 9 * minute;
    block = await collectHyperliquid({ previous: block, now, dependencies: { clock: () => now, fetcher } });
    assert.equal(block.stats.requests, 4);
    assert.equal(block.stats.books_requested, 2);
    assert.ok(Buffer.byteLength(JSON.stringify(block)) <= 32 * 1024);
    const snapshot = hyperliquidWorkspaceSnapshot(block, now);
    assert.deepEqual(snapshot?.perps.map(p => p.ticker), ["BTC", "ETH", "SOL", "HYPE"]);
    assert.deepEqual(snapshot?.contracts.map(c => c.coin), ["#1000", "#1010"]);
    assert.equal(snapshot?.perps[0]?.mark_history?.length, i + 1);
    if (i === 0) {
      assert.equal(privatePairMarks(block, now).size, 4);
      for (const [index, row] of raw[1].entries()) {
        row.dayNtlVlm = long;
        if (index >= 4) Object.assign(row, { markPx: long, oraclePx: long, funding: long, openInterest: long });
      }
    }
  }
});
