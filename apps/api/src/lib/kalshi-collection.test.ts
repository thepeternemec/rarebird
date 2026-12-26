import assert from "node:assert/strict";
import { test } from "node:test";
import { targetTickers, targetIds, targetSeries } from "./kalshi-targets.js";
import { collectKalshi, KALSHI_MAX_BYTES, kalshiEnabled, KalshiSnapshotSchema, pruneKalshi } from "./kalshi.js";

const now = Date.parse("2026-12-20T12:00:00Z");
const iso = (ms: number) => new Date(ms).toISOString();
const stamp = (ms: number) => new Date(ms).toUTCString();
function book(series: string, id = 1) {
  const event_ticker = series + "-26DEC";
  return {
    ticker: event_ticker + "-T" + id, event_ticker,
    title: "Test question?", yes_sub_title: "Test outcome", rules_primary: "The test index must exceed 5.",
    status: "active", market_type: "binary", notional_value_dollars: "1.0000",
    open_time: iso(now - 3600_000), close_time: iso(now + 3600_000),
    yes_ask_dollars: "0.5312", yes_bid_dollars: "0.521", yes_ask_size_fp: "5.00", yes_bid_size_fp: "1.00",
  };
}
const page = (markets: unknown[], at = now) => Response.json({ markets, cursor: "do-not-follow" }, { headers: { date: stamp(at) } });

async function batch(reply: (series: string) => Response) {
  const calls: { url: string; init?: RequestInit }[] = [];
  const result = await collectKalshi(() => now, async (input, init) => {
    calls.push({ url: String(input), init });
    const series = new URL(String(input)).searchParams.get("series_ticker");
    return series ? reply(series) : page([]);
  });
  assert.deepEqual(calls.map(c => c.url).sort(), [
    ...["KXBTCD", "KXFEDDECISION"].map(series =>
      "https://external-api.kalshi.com/trade-api/v2/markets?status=open&series_ticker=" + series + "&limit=100"),
    "https://external-api.kalshi.com/trade-api/v2/markets?tickers=" + targetTickers.join(","),
  ]);
  for (const { init } of calls) {
    assert.equal(init?.redirect, "error");
    assert.ok(init?.signal);
    assert.equal(new Headers(init.headers).has("authorization"), false);
  }
  assert.deepEqual(KalshiSnapshotSchema.parse(result), result);
  assert.ok(Buffer.byteLength(JSON.stringify(result)) <= KALSHI_MAX_BYTES);
  return result;
}

test("Two fixed series and one shared ticker batch are read, preserving fractional-cent asks and the source timestamp", async () => {
  const result = await batch(id => page([book(id)], now - 60_000));
  assert.equal(result.status, "partial");
  assert.equal(result.crypto, undefined);
  assert.equal(result.markets.length, 2);
  assert.equal(result.generated_at, iso(now));
  assert.equal(result.valid_until, iso(now + 11 * 60_000));
  for (const row of result.markets) {
    assert.equal(row.yes_bid, 52.1);
    assert.equal(row.yes_ask, 53.12);
    assert.equal(row.observed_at, iso(now - 60_000));
    assert.equal(new URL(row.href).searchParams.get("op_market_ticker"), row.ticker);
  }
});

test("Only active, identified, two-sided binary contracts with settlement terms survive", async () => {
  const changes = [
    { status: "closed" }, { result: "yes" }, { mve_collection_ticker: "MVE" }, { market_type: "scalar" },
    { close_time: iso(now) }, { open_time: iso(now + 1) }, { rules_primary: "" }, { notional_value_dollars: "2" },
    { yes_bid_size_fp: "0.00" }, { yes_ask_size_fp: "-1" }, { yes_bid_dollars: 0.1 }, { yes_bid_dollars: "0.0000" },
    { yes_ask_dollars: "1.0000" }, { yes_ask_dollars: "0.12345" }, { yes_ask_dollars: "0.521" }, { yes_ask_dollars: "0.49" },
    { ticker: "OTHER" }, { event_ticker: "INVALID" }, { yes_ask_dollars: null, yes_ask: 52 },
  ];
  const result = await batch(id => page([null, book(id), book(id), ...changes.map((change, i) => ({ ...book(id, i + 2), ...change }))]));
  assert.equal(result.status, "empty");
  assert.deepEqual(result.markets, []);
});

test("A failed page leaves the healthy series available without retrying", async () => {
  const result = await batch(id => id === "KXBTCD" ? page([book(id)]) : new Response(null, { status: 429 }));
  assert.equal(result.status, "partial");
  assert.deepEqual(result.markets.map(m => m.ticker), [book("KXBTCD").ticker]);
  const invalid = await batch(id => id === "KXBTCD" ? Response.json({}) : new Response("broken"));
  assert.equal(invalid.status, "unavailable");
});

test("Stale and future responses fail closed, and expired contracts disappear on reads", async () => {
  const stale = await batch(id => page([book(id)], id === "KXBTCD" ? now - 12 * 60_000 : now + 1000));
  assert.equal(stale.status, "unavailable");
  assert.deepEqual(stale.markets, []);
  const fresh = await batch(id => page([{ ...book(id), close_time: iso(now + (id === "KXBTCD" ? 1000 : 3600_000)) }]));
  assert.equal(pruneKalshi(fresh, now - 1), undefined);
  assert.deepEqual(pruneKalshi(fresh, now + 1000)?.markets.map(m => m.ticker), [book("KXFEDDECISION").ticker]);
  assert.equal(pruneKalshi(fresh, now + 12 * 60_000), undefined);
});

test("The collector caps source bodies, result counts and serialized bytes", async () => {
  const oversized = await batch(id => id === "KXBTCD" ? page([book(id), "x".repeat(350_000)]) :
    Response.json({ markets: [book(id)] }, { headers: { "content-length": "350001" } }));
  assert.equal(oversized.status, "unavailable");
  const many = await batch(id => page(Array.from({ length: 30 }, (_, i) => book(id, i))));
  assert.equal(many.markets.length, 32);
  const large = await batch(id => page(Array.from({ length: 16 }, (_, i) => ({ ...book(id, i), rules_primary: "é".repeat(2000) }))));
  assert.ok(large.markets.length > 0 && large.markets.length < 32);
});

test("Kalshi is gated by production, the pipeline, low usage and a provider kill switch", () => {
  const enabled = { VERCEL_ENV: "production", RAREBIRD_PIPELINE_ENABLED: "true", RAREBIRD_LOW_USAGE: "true", RAREBIRD_KALSHI_ENABLED: "true" };
  const prior = new Map(Object.keys(enabled).map(key => [key, process.env[key]]));
  try {
    Object.assign(process.env, enabled);
    assert.equal(kalshiEnabled(), true);
    for (const key of Object.keys(enabled)) {
      Object.assign(process.env, enabled, { [key]: key === "VERCEL_ENV" ? "preview" : "false" });
      assert.equal(kalshiEnabled(), false);
    }
  } finally {
    for (const [key, value] of prior) {
      if (value === undefined) delete process.env[key];
      else process.env[key] = value;
    }
  }
});

test("The reviewed cross-venue list has unique IDs and one capped batch with no per-ticker fallback", async () => {
  assert.equal(targetTickers.length, 48);
  assert.equal(new Set(targetTickers).size, targetTickers.length);
  assert.equal(new Set(targetIds).size, targetTickers.length);
  for (const ticker of targetTickers) assert.ok(targetSeries(ticker, ticker.slice(0, ticker.lastIndexOf("-"))));
  assert.equal(targetSeries("KXNBA-27-BOS", "KXNBA-28"), undefined);
  const calls: string[] = [];
  const snapshot = await collectKalshi(() => now, async url => {
    calls.push(String(url));
    const series = new URL(String(url)).searchParams.get("series_ticker");
    if (series) return page([book(series)]);
    return new Response(null, { status: 429 });
  });
  assert.equal(calls.length, 3);
  assert.deepEqual(snapshot.markets.map(m => m.event_ticker), ["KXFEDDECISION-26DEC", "KXBTCD-26DEC"]);
});
