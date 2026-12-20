import assert from "node:assert/strict";
import test from "node:test";
import { collectHyperliquid, HYPERLIQUID_MAX_BYTES, hyperliquidWorkspaceSnapshot,
  HyperliquidMemorySchema, type HyperliquidMemory } from "./hyperliquid.js";

const minute = 60_000;
const boundary = Date.parse("2026-12-17T21:30:00Z");
const now = boundary + 12_345;
type Request = { coin: string; interval: string; startTime: number; endTime: number };
function candles({ coin, startTime, endTime }: Request) {
  return Array.from({ length: (endTime + 1 - startTime) / minute }, (_, index) => {
    const t = startTime + index * minute;
    return { t, T: t + minute - 1, s: coin, i: "1m", c: String(100 + index / 100), n: 12 };
  });
}

async function collect(options: {
  previous?: HyperliquidMemory; at?: number; enabled?: boolean; symbols?: string[];
  reply?: (req: Request) => Response;
} = {}) {
  const { previous, at = now, symbols = ["BTC"], reply = req => Response.json(candles(req)) } = options;
  const requests: Request[] = [];
  const fetcher: typeof fetch = async (_url, init) => {
    const { type, req, coin } = JSON.parse(String(init?.body));
    if (type === "outcomeMeta") return Response.json({ questions: [], outcomes: [{ outcome: 123,
      name: "Recurring", quoteToken: "USDC", sideSpecs: [{ name: "Yes" }, { name: "No" }],
      description: "class:priceBinary|underlying:BTC|expiry:20261218-0930|targetPrice:46000|period:1d" }] });
    if (type === "metaAndAssetCtxs") return Response.json([{ universe: symbols.map(name => ({ name })) },
      symbols.map(() => ({ markPx: "46020", oraclePx: "45800", funding: "0", openInterest: "200", dayNtlVlm: "500" }))]);
    if (type === "l2Book") return Response.json({ coin, time: at, levels: [
      [{ px: "0.49", sz: "200", n: 1 }], [{ px: "0.51", sz: "200", n: 1 }],
    ] });
    if (type !== "candleSnapshot") throw new Error("unexpected request");
    requests.push(req);
    return reply(req);
  };
  const block = await collectHyperliquid({ previous, now: at, minuteCandles: options.enabled,
    dependencies: { clock: () => at, fetcher } });
  const snapshot = hyperliquidWorkspaceSnapshot(block, at);
  return { block, requests, snapshot, btc: snapshot?.perps.find(p => p.ticker === "BTC") };
}

test("minute candles default off, restrict symbols, and never replace marks, interest or Yes history", async () => {
  const off = await collect();
  assert.equal(off.requests.length, 0);
  assert.equal(off.btc?.minute_closes, undefined);
  const result = await collect({ enabled: true, symbols: ["BTC", "DOGE", "XRP", "SOL", "BNB", "HYPE", "ETH", "xyz:BTC"] });
  assert.deepEqual(result.requests.map(req => req.coin).sort(), ["BTC", "ETH", "HYPE", "SOL"]);
  for (const req of result.requests) assert.deepEqual(req, {
    coin: req.coin, interval: "1m", startTime: boundary - 61 * minute, endTime: boundary - 1,
  });
  assert.equal(result.block.stats.requests, 7);
  assert.ok(result.block.stats.bytes > off.block.stats.bytes);
  assert.equal(result.block.status, "ready");
  assert.deepEqual(result.btc?.minute_closes, {
    start: boundary - 60 * minute, closes: candles(result.requests[0]!).map(row => Number(row.c)),
  });
  assert.deepEqual(result.btc?.mark_history, off.btc?.mark_history);
  assert.deepEqual(result.snapshot?.contracts, off.snapshot?.contracts);
  assert.equal(hyperliquidWorkspaceSnapshot(result.block, now + 12 * minute - 1)?.perps[0]?.minute_closes?.closes.length, 61);
  assert.equal(hyperliquidWorkspaceSnapshot(result.block, now + 12 * minute), null);
});

test("a repeat minute needs no fetch, then only missing closes are appended and the oldest roll off", async () => {
  const first = await collect({ enabled: true });
  const previous = HyperliquidMemorySchema.parse(JSON.parse(JSON.stringify(first.block)));
  const repeat = await collect({ previous, enabled: true, at: now + 10_000 });
  assert.deepEqual(repeat.requests, []);
  assert.deepEqual(repeat.btc?.minute_closes, first.btc?.minute_closes);
  const next = await collect({ previous, enabled: true, at: boundary + 10 * minute });
  assert.deepEqual(next.requests, [{ coin: "BTC", interval: "1m", startTime: boundary, endTime: boundary + 10 * minute - 1 }]);
  assert.deepEqual(next.btc?.minute_closes, {
    start: boundary - 50 * minute,
    closes: [...first.btc!.minute_closes!.closes.slice(10), ...candles(next.requests[0]!).map(row => Number(row.c))],
  });
  assert.equal(next.btc?.mark_history?.length, 2);
  assert.equal(next.snapshot?.contracts[0]?.quote_history?.length, 2);
  const disabled = await collect({ previous, at: now + 10 * minute });
  assert.deepEqual(disabled.requests, []);
  assert.equal(disabled.block.minute_closes, undefined);
});

test("unavailable, duplicate or unrecognized contexts never trigger candle collection", async () => {
  const { block: previous } = await collect({ enabled: true });
  for (const symbols of [[], ["BTC", "BTC"], ["XRP", "xyz:BTC", "btc"]]) {
    const result = await collect({ enabled: true, previous, symbols, at: now + 10 * minute });
    assert.deepEqual(result.requests, []);
    assert.equal(result.btc?.observed_at, new Date(now).toISOString());
  }
});

test("a malformed, incomplete or oversized response never fabricates a minute or blocks the book", async () => {
  const replies: ((req: Request) => Response)[] = [
    () => new Response(null, { status: 503 }),
    () => new Response(" ".repeat(16 * 1024 + 1)),
    req => Response.json(candles(req).slice(1)),
    req => Response.json(candles(req).reverse()),
    req => Response.json(candles(req).map((row, i, all) => i === 1 ? all[0] : row)),
    ...[{ s: "ETH" }, { i: "5m" }, { T: boundary - 1 }, { n: 0 }, { c: "0" }, { c: "-1" }, { c: "NaN" }, { c: 50 }]
      .map(change => (req: Request) => Response.json(candles(req).map((row, i) => i === 2 ? { ...row, ...change } : row))),
  ];
  for (const reply of replies) {
    const result = await collect({ enabled: true, reply });
    assert.equal(result.requests.length, 1);
    assert.equal(result.block.stats.requests, 4);
    assert.equal(result.btc?.minute_closes, undefined);
    assert.equal(result.block.status, "ready");
    assert.equal(result.snapshot?.contracts[0]?.quote?.midpoint_cents, 50);
  }
});

test("a missed batch hides stale closes, keeps other symbols and fills the gap on the next run", async () => {
  const first = await collect({ enabled: true });
  const failed = await collect({ enabled: true, previous: first.block, at: now + 10 * minute, symbols: ["BTC", "SOL"],
    reply: req => req.coin === "BTC" ? new Response(null, { status: 503 }) : Response.json(candles(req)) });
  assert.equal(failed.btc?.minute_closes, undefined);
  assert.equal(failed.snapshot?.perps.find(p => p.ticker === "SOL")?.minute_closes?.closes.length, 61);
  const recovered = await collect({ enabled: true, previous: failed.block, at: now + 20 * minute });
  assert.deepEqual(recovered.requests, [{ coin: "BTC", interval: "1m", startTime: boundary, endTime: boundary + 20 * minute - 1 }]);
  assert.equal(recovered.btc?.minute_closes?.closes.length, 61);
  assert.equal(recovered.btc?.minute_closes?.start, boundary - 40 * minute);
});

test("crowded snapshots discard optional trade closes before any private or public observations", async () => {
  const symbols = ["BTC", "ETH", "SOL", "HYPE", "DOGE", "XRP", "ZEC", "BNB"];
  const at = now - 9 * minute;
  const { block: previous } = await collect({ symbols, at });
  const long = "1." + "2".repeat(75);
  for (const id of Object.keys(previous.context_series)) {
    previous.context_series[id] = Array.from({ length: 7 }, (_, index) => ({
      observed_at: new Date(at - (6 - index) * 9 * minute).toISOString(),
      mark: "46020", open_interest: long, day_notional_volume: long, oracle: long, funding_rate: long,
    }));
  }
  const base = await collect({ symbols, previous });
  const { block } = await collect({ symbols, previous, enabled: true,
    reply: req => Response.json(candles(req).map(row => ({ ...row, c: "100.12345678912345" }))) });
  assert.equal(Object.keys(base.block.contexts).length, 8);
  assert.deepEqual(block.context_series, base.block.context_series);
  assert.deepEqual(block.observations, base.block.observations);
  assert.equal(block.minute_closes, undefined);
  assert.ok(Buffer.byteLength(JSON.stringify(block)) <= HYPERLIQUID_MAX_BYTES);
});
