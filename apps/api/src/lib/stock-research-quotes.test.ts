import assert from "node:assert/strict";
import { test } from "node:test";
import { researchQuoteIds, researchStockQuotes } from "./stock-research-quotes.js";

test("research quote requests accept only bounded stock catalog identities", () => {
  assert.deepEqual(researchQuoteIds("b_bb964843350e,b_bb964843350e"), ["b_bb964843350e"]);
  for (const raw of ["", "NVDA", "b_06c91290de1c", "https://example.com"]) assert.throws(() => researchQuoteIds(raw));
});
test("Alpaca quotes retain timestamp and feed, reject crossed or future quotes and never invent a trade price", async () => {
  const key = process.env.ALPACA_API_KEY, secret = process.env.ALPACA_SECRET_KEY, feed = process.env.RAREBIRD_STOCK_FEED;
  process.env.ALPACA_API_KEY = "test-key"; process.env.ALPACA_SECRET_KEY = "test-secret"; process.env.RAREBIRD_STOCK_FEED = "iex";
  const now = Date.parse("2026-11-27T16:00:00Z");
  let quote = { bp: 99, ap: 101, bs: 5, as: 5, t: new Date(now - 300_000).toISOString() };
  const fetcher = (async (input: unknown) => {
    const url = new URL(String(input));
    assert.equal(url.hostname, "data.alpaca.markets");
    assert.equal(url.searchParams.get("feed"), "iex");
    assert.equal(url.searchParams.get("symbols"), "NVDA");
    assert.equal(url.pathname, "/v2/stocks/snapshots");
    return Response.json({ NVDA: { latestQuote: quote } });
  }) as typeof fetch;
  try {
    const data = await researchStockQuotes(["b_bb964843350e"], fetcher, now);
    assert.equal(data.quotes.b_bb964843350e?.midpoint, 100);
    assert.equal(data.quotes.b_bb964843350e?.observed_at, quote.t, "old quotes keep their original timestamp");
    assert.equal(data.feed, "iex");
    assert.ok(!JSON.stringify(data).includes("test-secret"));
    quote = { ...quote, ap: 98 };
    assert.deepEqual((await researchStockQuotes(["b_bb964843350e"], fetcher, now)).quotes, {});
    quote = { ...quote, ap: 101, t: new Date(now + 60_000).toISOString() };
    assert.deepEqual((await researchStockQuotes(["b_bb964843350e"], fetcher, now)).quotes, {});
  } finally {
    for (const [name, value] of Object.entries({ ALPACA_API_KEY: key, ALPACA_SECRET_KEY: secret, RAREBIRD_STOCK_FEED: feed })) {
      if (value === undefined) delete process.env[name]; else process.env[name] = value;
    }
  }
});

test("last stock prices survive a weekend and missing two-sided quotes", async () => {
  const saved = { ALPACA_API_KEY: process.env.ALPACA_API_KEY, ALPACA_SECRET_KEY: process.env.ALPACA_SECRET_KEY, RAREBIRD_STOCK_FEED: process.env.RAREBIRD_STOCK_FEED };
  Object.assign(process.env, { ALPACA_API_KEY: "test-key", ALPACA_SECRET_KEY: "test-secret", RAREBIRD_STOCK_FEED: "iex" });
  const now = Date.parse("2026-11-29T12:00:00Z");
  let snapshot: Record<string, unknown> = {
    latestTrade: { p: 110, t: "2026-11-27T17:59:00Z" },
    latestQuote: { bp: 0, ap: 0, t: "2026-11-27T18:00:00Z" },
    dailyBar: { c: 110, t: "2026-11-27T05:00:00Z" },
    prevDailyBar: { c: 100, t: "2026-11-25T05:00:00Z" },
  };
  const fetcher = (async () => Response.json({ NVDA: snapshot })) as typeof fetch;
  try {
    const result = await researchStockQuotes(["b_bb964843350e"], fetcher, now);
    assert.deepEqual(result.quotes, {});
    const price = result.prices!.b_bb964843350e!;
    assert.equal(price.price, 110);
    assert.equal(price.observed_at, "2026-11-27T17:59:00Z");
    assert.equal(price.kind, "trade");
    assert.ok(Math.abs(price.change_percent! - 10) < 1e-9);
    snapshot = { ...snapshot, latestTrade: { p: -1, t: "2026-11-27T18:01:00Z" }, minuteBar: { c: 112, t: "2026-11-27T18:02:00Z" } };
    assert.equal((await researchStockQuotes(["b_bb964843350e"], fetcher, now)).prices!.b_bb964843350e!.price, 112);
    snapshot = { ...snapshot, minuteBar: { c: 999, t: "2026-11-30T18:02:00Z" } };
    const close = (await researchStockQuotes(["b_bb964843350e"], fetcher, now)).prices!.b_bb964843350e!;
    assert.equal(close.price, 110);
    assert.equal(close.kind, "daily_close");
    snapshot = { ...snapshot, latestTrade: { p: 115, t: "2026-11-30T12:00:00Z" } };
    const premarket = (await researchStockQuotes(["b_bb964843350e"], fetcher, Date.parse("2026-11-30T13:00:00Z"))).prices!.b_bb964843350e!;
    assert.ok(Math.abs(premarket.change_percent! - (115 / 110 - 1) * 100) < 1e-9, "premarket compares to the latest completed session");
  } finally {
    for (const [name, value] of Object.entries(saved)) { if (value === undefined) delete process.env[name]; else process.env[name] = value; }
  }
});

test("snapshot failure preserves the quote response and rejects invalid selections", async () => {
  const saved = { ALPACA_API_KEY: process.env.ALPACA_API_KEY, ALPACA_SECRET_KEY: process.env.ALPACA_SECRET_KEY };
  Object.assign(process.env, { ALPACA_API_KEY: "test-key", ALPACA_SECRET_KEY: "test-secret" });
  const now = Date.parse("2026-11-29T12:00:00Z");
  const fetcher = (async (input: unknown) => new URL(String(input)).pathname.endsWith("snapshots")
    ? new Response(null, { status: 503 })
    : Response.json({ quotes: { NVDA: { bp: 99, ap: 101, t: "2026-11-27T17:59:00Z" } } })) as typeof fetch;
  try {
    const result = await researchStockQuotes(["b_bb964843350e"], fetcher, now);
    assert.equal(result.prices!.b_bb964843350e!.price, 100);
    assert.equal(result.prices!.b_bb964843350e!.kind, "midpoint");
    assert.equal(result.prices!.b_bb964843350e!.change_percent, null);
    assert.throws(() => researchQuoteIds(Array.from({ length: 101 }, (_, i) => `unknown_${i}`).join(",")));
  } finally {
    for (const [name, value] of Object.entries(saved)) { if (value === undefined) delete process.env[name]; else process.env[name] = value; }
  }
});
