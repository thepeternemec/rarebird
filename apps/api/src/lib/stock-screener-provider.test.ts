import assert from "node:assert/strict";
import { test } from "node:test";
import { fetchStockFrame, stockBarFetchStart, stockFeedConfig, STOCK_SYMBOLS, type StockFetchWatermarks } from "./stock-screener-provider.js";
import { stockWebhookConfig, stockWebhookSignature } from "./stock-screener-delivery.js";
import { readStockScreener, runStockScreener } from "./stock-screener-store.js";

test("stock adapter verifies actual US-share identities and pages symbols without a delayed fallback", async () => {
  const saved = { ...process.env };
  const symbols = ["NVDA", "AAPL", "MSFT", "GOOGL", "SPY"];
  try {
    process.env.ALPACA_API_KEY = "test-key"; process.env.ALPACA_SECRET_KEY = "test-secret"; process.env.RAREBIRD_STOCK_FEED = "iex";
    const requests: string[] = [], now = Date.now();
    const fetcher: typeof fetch = async (input, init) => {
      const url = new URL(String(input)); requests.push(url.pathname + url.search);
      assert.equal((init!.headers as Record<string, string>)["APCA-API-KEY-ID"], "test-key");
      assert.ok(["paper-api.alpaca.markets", "data.alpaca.markets"].includes(url.hostname));
      let value: unknown;
      if (url.pathname === "/v2/clock") value = { is_open: true, timestamp: new Date(now).toISOString() };
      else if (url.pathname === "/v2/assets") value = symbols.map(symbol => ({ symbol, class: "us_equity", exchange: "NASDAQ", status: "active", tradable: true }));
      else if (url.pathname === "/v2/stocks/bars") {
        assert.equal(url.searchParams.get("feed"), "iex"); assert.equal(url.searchParams.get("end"), new Date(now).toISOString());
        value = { bars: { [url.searchParams.has("page_token") ? "SPY" : "NVDA"]: [{ t: new Date(now - 60000).toISOString(), o: 10, h: 11, l: 9, c: 10, v: 100 }] }, next_page_token: url.searchParams.has("page_token") ? null : "second" };
      } else {
        const quote = { t: new Date(now).toISOString(), bp: 10, ap: 11, bs: 1, as: 1 };
        value = { quotes: { SPY: quote, MSFT: { ...quote, t: "invalid" } } };
      }
      return new Response(JSON.stringify(value));
    };
    const frame = await fetchStockFrame(now, fetcher, symbols);
    assert.equal(frame.instruments.NVDA!.asset_class, "us_equity"); assert.equal(frame.instruments.SPY!.bars.length, 1);
    assert.equal(frame.instruments.SPY!.quote?.time, now);
    assert.equal(frame.instruments.NVDA!.quote, null, "a missing bootstrap quote must leave room for the first stream update");
    assert.equal(frame.instruments.MSFT!.quote, null, "an unorderable timestamp cannot seed the stream");
    assert.equal(requests.filter(r => r.startsWith("/v2/assets?")).length, 1);
    assert.equal(requests.filter(r => r.startsWith("/v2/stocks/bars")).length, 2);
    await assert.rejects(fetchStockFrame(now, async () => new Response("", { status: 403 })), /stock_feed_not_entitled/);
    await assert.rejects(fetchStockFrame(now, async input => new Response(JSON.stringify(String(input).includes("clock") ? { is_open: true, timestamp: new Date(now).toISOString() } : { symbol: "NVDAx", class: "crypto" }))), /stock_identity_invalid/);
    process.env.RAREBIRD_STOCK_FEED = "delayed_sip";
    assert.equal(stockFeedConfig().configured, false);
    await assert.rejects(fetchStockFrame(now, fetcher), /stock_feed_not_configured/);
  } finally { process.env = saved; }
});
test("unconfigured stock reads and workers are explicit no-ops, never a synthetic quiet market", async () => {
  const saved = { ...process.env };
  try {
    delete process.env.ALPACA_API_KEY; delete process.env.APCA_API_KEY_ID; delete process.env.DATABASE_URL;
    const output = await readStockScreener();
    assert.equal(output.status, "not_configured"); assert.equal(output.active.length, 0);
    assert.equal(output.universe.length, 1528); assert.ok(output.coverage.every(c => !c.metrics));
    assert.equal((await runStockScreener()).status, "not_configured");
  } finally { process.env = saved; }
});
test("webhooks require explicit HTTPS configuration and use reproducible timestamped HMACs", () => {
  const saved = { ...process.env };
  try {
    process.env.RAREBIRD_STOCK_SCREENER_WEBHOOK_SECRET = "s".repeat(32);
    for (const url of ["http://example.com", "https://127.0.0.1", "https://[::1]", "https://localhost", "https://host.internal", "https://example.com:8443"]) {
      process.env.RAREBIRD_STOCK_SCREENER_WEBHOOK_URL = url; assert.equal(stockWebhookConfig().configured, false, url);
    }
    process.env.RAREBIRD_STOCK_SCREENER_WEBHOOK_URL = "https://example.com/alerts";
    assert.equal(stockWebhookConfig().configured, true);
    assert.equal(stockWebhookSignature("secret", "1", "{}"), stockWebhookSignature("secret", "1", "{}"));
    assert.notEqual(stockWebhookSignature("secret", "1", "{}"), stockWebhookSignature("secret", "2", "{}"));
  } finally { process.env = saved; }
});

test("a full constituent scan uses bounded batches and one bulk identity read", async () => {
  const saved = { ...process.env };
  process.env.ALPACA_API_KEY = "test"; process.env.ALPACA_SECRET_KEY = "test"; process.env.RAREBIRD_STOCK_FEED = "iex";
  let identities = 0, bars = 0, quotes = 0;
  const now = Date.now();
  try {
    const fetcher: typeof fetch = async input => {
      const url = new URL(String(input)), symbols = (url.searchParams.get("symbols") ?? "").split(",");
      let body: unknown;
      if (url.pathname === "/v2/clock") body = { is_open: true, timestamp: new Date(now).toISOString() };
      else if (url.pathname === "/v2/assets") {
        identities++;
        body = STOCK_SYMBOLS.map(symbol => ({ symbol, class: "us_equity", status: "active", tradable: true, exchange: "NASDAQ" }));
      } else {
        assert.ok(symbols.length <= 50, "request size is bounded");
        if (url.pathname.endsWith("/bars")) { bars++; body = { bars: {}, next_page_token: null }; }
        else { quotes++; body = { quotes: {} }; }
      }
      return new Response(JSON.stringify(body));
    };
    const frame = await fetchStockFrame(now, fetcher);
    assert.equal(Object.keys(frame.instruments).length, 1529);
    assert.equal(identities, 1);
    assert.equal(bars, 31); assert.equal(quotes, 31);
    assert.equal(frame.instruments["BRK.B"]!.verified, true);
  } finally { process.env = saved; }
});


test("stock fetch starts are per-feed and per-symbol, with bounded overlap and old-hole repair", () => {
  const minute = 60000, now = Date.parse("2026-11-25T18:00:00Z"), bootstrap = now - 100 * minute;
  const watermarks: StockFetchWatermarks = { feed: "iex", symbols: {
    NVDA: { first: bootstrap + minute, latest: now - minute, missing: null },
    SPY: { first: bootstrap + minute, latest: now - minute, missing: now - 80 * minute },
    OLD: { first: bootstrap + minute, latest: now - 11 * minute, missing: null },
    SHORT: { first: now - 50 * minute, latest: now - minute, missing: null },
  } };
  assert.equal(stockBarFetchStart(now, "NVDA", "iex", watermarks), now - 6 * minute);
  assert.equal(stockBarFetchStart(now, "SPY", "iex", watermarks), now - 80 * minute);
  for (const symbol of ["MISSING", "OLD", "SHORT"]) assert.equal(stockBarFetchStart(now, symbol, "iex", watermarks), bootstrap);
  assert.equal(stockBarFetchStart(now, "NVDA", "sip", watermarks), bootstrap, "never borrow progress across feed identities");
  const early = Date.parse("2026-11-25T15:00:00Z");
  assert.equal(stockBarFetchStart(early, "NVDA", "iex", { feed: "iex", symbols: { NVDA: { first: early - 30 * minute, latest: early - minute, missing: null } } }), early - 6 * minute, "the first regular-session minute is a complete early-session baseline");
});

test("incremental stock requests isolate missing symbols and page repaired history", async () => {
  const saved = { ...process.env }, minute = 60000, now = Date.parse("2026-11-25T18:00:00Z");
  try {
    process.env.ALPACA_API_KEY = "test"; process.env.ALPACA_SECRET_KEY = "test"; process.env.RAREBIRD_STOCK_FEED = "iex";
    const requests: URL[] = [], symbols = ["NVDA", "SPY", "AAPL"];
    const fetcher: typeof fetch = async input => {
      const url = new URL(String(input)); requests.push(url);
      const body = url.pathname === "/v2/clock" ? { is_open: true, timestamp: new Date(now).toISOString() }
        : url.pathname === "/v2/assets" ? symbols.map(symbol => ({ symbol, class: "us_equity", exchange: "NASDAQ", status: "active", tradable: true }))
        : url.pathname.endsWith("/bars") ? { bars: {}, next_page_token: null } : { quotes: {} };
      return new Response(JSON.stringify(body));
    };
    await fetchStockFrame(now, fetcher, symbols, { feed: "iex", symbols: {
      NVDA: { first: now - 99 * minute, latest: now - minute, missing: null },
      SPY: { first: now - 99 * minute, latest: now - minute, missing: now - 80 * minute },
    } });
    const bars = requests.filter(url => url.pathname.endsWith("/bars"));
    assert.equal(bars.length, 3);
    const starts = Object.fromEntries(bars.map(url => [url.searchParams.get("symbols"), Date.parse(url.searchParams.get("start")!)]));
    assert.deepEqual(starts, { NVDA: now - 6 * minute, SPY: now - 80 * minute, AAPL: now - 100 * minute });
  } finally { process.env = saved; }
});

test("closed stock clock skips bar, quote and lazy persisted-watermark reads", async () => {
  const saved = { ...process.env }, now = Date.parse("2026-11-25T22:00:00Z"), requests: string[] = [];
  try {
    process.env.ALPACA_API_KEY = "test"; process.env.ALPACA_SECRET_KEY = "test"; process.env.RAREBIRD_STOCK_FEED = "iex";
    const frame = await fetchStockFrame(now, async input => {
      const url = new URL(String(input)); requests.push(url.pathname);
      assert.ok(["/v2/clock", "/v2/assets"].includes(url.pathname));
      return new Response(JSON.stringify(url.pathname === "/v2/clock" ? { is_open: false, timestamp: new Date(now).toISOString() }
        : [{ symbol: "SPY", class: "us_equity", exchange: "ARCA", status: "active", tradable: true }]));
    }, ["SPY"], async () => { assert.fail("closed sessions must not load watermarks"); });
    assert.equal(frame.session_open, false); assert.equal(frame.instruments.SPY!.bars.length, 0);
    assert.deepEqual(requests, ["/v2/clock", "/v2/assets"]);
  } finally { process.env = saved; }
});
