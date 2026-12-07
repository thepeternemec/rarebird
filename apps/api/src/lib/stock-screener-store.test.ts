import assert from "node:assert/strict";
import { createHmac } from "node:crypto";
import { test } from "node:test";
import postgres from "postgres";
import type { StockAlert, StockBar, StockFrame } from "@rarebird/contracts";
import type { Sql } from "@rarebird/db";
import { evolveStockAlert, screenStock } from "./stock-screener-engine.js";
import { stockFixture } from "./stock-screener-fixtures.js";
import { STOCK_SCREENER_SCHEMA } from "./stock-screener-schema.js";
import { readStockScreener, runStockScreener } from "./stock-screener-store.js";
import { deliverStockEvents } from "./stock-screener-delivery.js";

const connection = process.env.RAREBIRD_INTELLIGENCE_TEST_DATABASE_URL;
if (connection) {
  const url = new URL(connection);
  if (!["localhost", "127.0.0.1"].includes(url.hostname) || url.pathname !== "/rarebird_intelligence_test") throw new Error("Stock tests require the dedicated localhost test database.");
}
const reset = "truncate public.rarebird_stock_outbox,public.rarebird_stock_events,public.rarebird_stock_alerts,public.rarebird_stock_worker,public.rarebird_stock_bars restart identity";
function configure() {
  process.env.ALPACA_API_KEY = "synthetic-test"; process.env.ALPACA_SECRET_KEY = "synthetic-test";
  process.env.RAREBIRD_STOCK_FEED = "iex";
  process.env.RAREBIRD_STOCK_SCREENER_WEBHOOK_URL = "https://example.com/test-receiver";
  process.env.RAREBIRD_STOCK_SCREENER_WEBHOOK_SECRET = "test-secret-".repeat(4);
}
function refresh(frame: StockFrame, now: number) {
  frame.received_at = frame.session_checked_at = new Date(now).toISOString();
  for (const a of Object.values(frame.instruments)) a.quote!.time = now - 1000;
  return frame;
}
test("Postgres stock lifecycle is atomic, cursor-replayable and idempotent, with signed durable delivery", { skip: !connection, timeout: 45000 }, async () => {
  const saved = { ...process.env }, sql = postgres(connection!, { prepare: false, max: 3, onnotice: () => {} });
  configure();
  let now = Date.parse("2026-11-25T16:00:00Z"), frame = stockFixture(), fetches = 0;
  const deps = { sql, now: () => now, fetchFrame: async () => { fetches++; return frame; }, deliver: false };
  try {
    await sql.unsafe(STOCK_SCREENER_SCHEMA); await sql.unsafe(reset);
    assert.equal((await runStockScreener(deps)).alerts, 4);
    const initial = await readStockScreener({ limit: 2, after: "0" }, { sql, now });
    assert.equal(initial.status, "monitoring"); assert.equal(initial.active.length, 4);
    assert.match(initial.message, /Screening 4 of 1528/);
    assert.match(initial.message, /1524 on hold/);
    assert.deepEqual(initial.coverage_counts, { screened: 4, held: 1524, warming_up: 0, with_measurement: 4 });
    assert.equal(initial.events.length, 2); assert.equal(initial.has_more, true);
    assert.equal(initial.next_cursor, "2"); assert.equal(initial.delivery.pending, 4);
    const original = initial.active.find(a => a.symbol === "NVDA")!;
    assert.equal((await runStockScreener(deps)).events, 0);
    const page2 = await readStockScreener({ after: initial.next_cursor, limit: 2 }, { sql, now });
    assert.equal(page2.events.length, 2); assert.equal(page2.has_more, false); assert.equal(page2.next_cursor, "4");
    assert.deepEqual(page2.active.find(a => a.symbol === "NVDA")!.reference, original.reference);
    const before = fetches;
    await readStockScreener({}, { sql, now }); await readStockScreener({}, { sql, now });
    assert.equal(fetches, before, "public reads never collect");
    const bodies: string[] = [], eventIds = new Set<string>();
    const receiver: typeof fetch = async (_url, init) => {
      const headers = init!.headers as Record<string, string>, body = String(init!.body);
      assert.equal(headers["X-Rarebird-Signature"], "v1=" + createHmac("sha256", process.env.RAREBIRD_STOCK_SCREENER_WEBHOOK_SECRET!).update(`${headers["X-Rarebird-Timestamp"]}.${body}`).digest("hex"));
      eventIds.add(headers["X-Rarebird-Event-ID"]!); bodies.push(body);
      assert.notEqual(JSON.parse(body).sequence, "0");
      return new Response(null, { status: bodies.length === 1 ? 503 : 204 });
    };
    assert.equal((await deliverStockEvents(sql, { fetcher: receiver, now: () => now })).delivered, 3);
    now += 31000;
    assert.equal((await deliverStockEvents(sql, { fetcher: receiver, now: () => now })).delivered, 1);
    assert.equal(eventIds.size, 4); assert.equal(bodies.length, 5, "retry uses the same event ID");
    assert.equal((await deliverStockEvents(sql, { fetcher: receiver, now: () => now })).delivered, 0);
    const held = await runStockScreener({ ...deps, fetchFrame: async () => { throw new Error("stock_feed_unavailable"); } });
    assert.equal(held.events, 4);
    const heldRead = await readStockScreener({}, { sql, now });
    assert.equal(heldRead.status, "data_hold"); assert.ok(heldRead.active.every(a => a.state === "data_hold" && !a.closed_at));
    assert.ok(heldRead.coverage.every(row => row.reason_code === "source_error" && !row.metrics));
    now += 1000; frame = refresh(frame, now);
    assert.equal((await runStockScreener(deps)).events, 4, "resume is an update to each existing episode");
    const resumed = await readStockScreener({}, { sql, now });
    assert.equal(resumed.active.find(a => a.symbol === "NVDA")!.id, original.id);
    assert.deepEqual(resumed.active.find(a => a.symbol === "NVDA")!.reference, original.reference);
    assert.equal(resumed.active[0]!.version, 3);
    const stale = await readStockScreener({}, { sql, now: now + 130000 });
    assert.equal(stale.status, "data_hold"); assert.ok(stale.active.every(a => a.state === "data_hold"));
    assert.match(stale.message, /scan is stale/);
    assert.equal(stale.coverage_counts?.screened, 0);
    now = Date.parse(original.expires_at); frame = refresh(frame, now);
    assert.equal((await runStockScreener(deps)).events, 4);
    const expired = await readStockScreener({}, { sql, now });
    assert.equal(expired.active.length, 0); assert.ok(expired.recent.every(a => a.state === "expired"));
  } finally { await sql.end(); process.env = saved; }
});
test("all-held snapshots keep a measured spread hold and per-stock reasons without creating an alert", { skip: !connection }, async () => {
  const saved = { ...process.env }, sql = postgres(connection!, { prepare: false, onnotice: () => {} });
  configure();
  const frame = stockFixture(), now = Date.parse(frame.received_at);
  for (const stock of Object.values(frame.instruments)) {
    if (stock.symbol === "SPY") continue;
    if (stock.symbol !== "NVDA") { stock.bars.splice(30, 1); continue; }
    const mid = (stock.quote!.bid + stock.quote!.ask) / 2;
    stock.quote!.ask = mid * 1.001; stock.quote!.bid = mid * .999;
  }
  try {
    await sql.unsafe(STOCK_SCREENER_SCHEMA); await sql.unsafe(reset);
    const scan = await runStockScreener({ sql, frame, now: () => now, deliver: false });
    assert.equal(scan.events, 0);
    const feed = await readStockScreener({}, { sql, now });
    assert.equal(feed.status, "data_hold"); assert.equal(feed.active.length, 0);
    assert.deepEqual(feed.coverage_counts, { screened: 0, held: 1528, warming_up: 0, with_measurement: 1 });
    const nvda = feed.coverage.find(row => row.symbol === "NVDA")!;
    assert.equal(nvda.reason_code, "wide_spread"); assert.equal(nvda.baseline?.contiguous_minutes, 66);
    assert.ok(nvda.metrics!.spread_bps > 15);
    assert.equal(feed.coverage.find(row => row.symbol === "AAPL")?.reason_code, "sequence_gap");
    const aged = await readStockScreener({}, { sql, now: now + 90_001 });
    assert.equal(aged.coverage_counts?.with_measurement, 0);
    assert.ok(aged.coverage.every(r => r.reason_code === "stale_market" && !r.metrics && !r.baseline));
    // Old worker snapshots remain readable without inventing diagnostics.
    await sql.unsafe("update public.rarebird_stock_worker set snapshot=snapshot #- '{coverage,0,reason_code}' #- '{coverage,0,baseline}'");
    const legacy = (await readStockScreener({}, { sql, now })).coverage[0]!;
    assert.equal(legacy.reason_code, "legacy_snapshot"); assert.equal(legacy.baseline, null);
  } finally { await sql.end(); process.env = saved; }
});
test("Postgres freezes first observations, scores closed setups and does not repair missed outcomes with backfills", { skip: !connection, timeout: 45000 }, async () => {
  const saved = { ...process.env }, sql = postgres(connection!, { prepare: false, max: 3, onnotice: () => {} });
  configure();
  let now = Date.parse("2026-11-25T16:00:00Z"), frame = stockFixture();
  const deps = { sql, now: () => now, fetchFrame: async () => frame, deliver: false };
  try {
    await sql.unsafe(STOCK_SCREENER_SCHEMA); await sql.unsafe(reset);
    await runStockScreener(deps);
    const initial = await readStockScreener({}, { sql, now }), reference = initial.active[0]!.reference;
    const issue = now;
    now += 15 * 60000 + 1000;
    for (const asset of Object.values(frame.instruments)) {
      const close = asset.symbol === "SPY" ? reference.benchmark_price : reference.price * 1.01;
      for (let minute = 0; minute < 15; minute++) asset.bars.push({ time: issue + minute * 60000, open: close, high: close, low: close, close, volume: 1000 });
      asset.quote = { time: now, bid: close * .9999, ask: close * 1.0001, bid_size: 10, ask_size: 10 };
    }
    frame = refresh(frame, now);
    await runStockScreener(deps);
    const scored = await readStockScreener({}, { sql, now });
    assert.equal(scored.evaluation.observed, 4); assert.equal(scored.evaluation.mean_cost_scenario_bps, null);
    assert.ok(scored.recent.every(a => a.outcomes[0]!.status === "observed" && a.state === "expired"));
    const originalClose = frame.instruments.NVDA!.bars.at(-1)!.close;
    frame.instruments.NVDA!.bars.at(-1)!.close *= 2;
    frame.instruments.NVDA!.bars.at(-1)!.high *= 2;
    now += 1000; refresh(frame, now); await runStockScreener(deps);
    const immutable = await sql.unsafe<Array<{ bar: { close: number } }>>("select bar from public.rarebird_stock_bars where symbol='NVDA' order by started_at desc limit 1");
    assert.equal(immutable[0]!.bar.close, originalClose);
    now = issue + 63 * 60000;
    refresh(frame, now); await runStockScreener(deps);
    const missed = await readStockScreener({}, { sql, now });
    assert.ok(missed.recent.every(a => a.outcomes[1]!.status === "missing"));
    // Old unsent notifications are discarded; they are still replayable through REST/MCP.
    let sends = 0;
    await deliverStockEvents(sql, { now: () => now, fetcher: async () => { sends++; return new Response(null, { status: 204 }); } });
    assert.equal(sends, 0);
  } finally { await sql.end(); process.env = saved; }
});

test("one setup is detected, delivered, updated, expired and measured through public replay", { skip: !connection, timeout: 45000 }, async () => {
  const saved = { ...process.env }, sql = postgres(connection!, { prepare: false, max: 3, onnotice: () => {} });
  configure();
  let now = Date.parse("2026-11-25T16:00:00Z");
  const issued = now, frame = stockFixture();
  for (const asset of Object.values(frame.instruments)) {
    if (!["NVDA", "SPY"].includes(asset.symbol)) asset.verified = false;
  }
  const deps = { sql, now: () => now, fetchFrame: async () => frame, deliver: false };
  const received = new Map<string, number>();
  let retryCreation = true;
  const receiver: typeof fetch = async (_url, init) => {
    const body = String(init!.body), headers = init!.headers as Record<string, string>;
    assert.equal(headers["X-Rarebird-Signature"], "v1=" + createHmac("sha256", process.env.RAREBIRD_STOCK_SCREENER_WEBHOOK_SECRET!)
      .update(`${headers["X-Rarebird-Timestamp"]}.${body}`).digest("hex"));
    const event = JSON.parse(body);
    assert.equal(event.alert.symbol, "NVDA");
    received.set(event.id, (received.get(event.id) ?? 0) + 1);
    if (event.type === "created" && retryCreation) { retryCreation = false; return new Response(null, { status: 503 }); }
    return new Response(null, { status: 204 });
  };
  try {
    await sql.unsafe(STOCK_SCREENER_SCHEMA); await sql.unsafe(reset);
    assert.equal((await runStockScreener(deps)).alerts, 1);
    const first = (await readStockScreener({}, { sql, now })).active[0]!;
    const query = { alert_id: first.id, after: "0", limit: 1 };
    await deliverStockEvents(sql, { now: () => now, fetcher: receiver });
    let page = await readStockScreener(query, { sql, now });
    assert.equal(page.event_delivery![0]!.status, "pending");
    now += 31000;
    await deliverStockEvents(sql, { now: () => now, fetcher: receiver });
    page = await readStockScreener(query, { sql, now });
    assert.equal(page.event_delivery![0]!.status, "delivered");
    assert.equal(page.event_delivery![0]!.attempts, 2);
    assert.ok(page.event_delivery![0]!.delivered_at);

    await runStockScreener({ ...deps, fetchFrame: async () => { throw new Error("stock_feed_unavailable"); } });
    await deliverStockEvents(sql, { now: () => now, fetcher: receiver });
    now += 1000; refresh(frame, now);
    await runStockScreener(deps);
    await deliverStockEvents(sql, { now: () => now, fetcher: receiver });

    for (const horizon of [15, 60]) {
      now = issued + horizon * 60000 + 1000;
      for (const asset of Object.values(frame.instruments)) {
        const close = asset.symbol === "SPY" ? first.reference.benchmark_price : first.reference.price * (horizon === 15 ? 1.01 : .99);
        asset.bars.push({ time: issued + (horizon - 1) * 60000, open: close, high: close, low: close, close, volume: 1000, observed_at: now });
      }
      refresh(frame, now);
      await runStockScreener(deps);
      await deliverStockEvents(sql, { now: () => now, fetcher: receiver });
    }
    const result = await readStockScreener({ alert_id: first.id, after: "0", limit: 50 }, { sql, now });
    assert.equal(result.active.length, 0);
    assert.equal(result.recent.length, 1);
    const final = result.recent[0]!;
    assert.equal(final.id, first.id);
    assert.deepEqual(final.reference, first.reference);
    assert.equal(final.state, "expired");
    assert.ok(final.outcomes.every(outcome => outcome.status === "observed"));
    assert.ok(final.outcomes[1]!.relative_return_bps! < 0, "unfavourable follow-through remains visible");
    assert.deepEqual(result.events.map(event => event.type), ["created", "data_hold", "updated", "measured", "expired", "measured"]);
    assert.deepEqual(result.events.map(event => event.alert.version), [1, 2, 3, 4, 5, 6]);
    assert.ok(result.event_delivery!.every(receipt => receipt.status === "delivered"));
    assert.equal(received.size, 6);
    assert.equal(result.evaluation.observed, 1);
    assert.equal(result.evaluation.mean_cost_scenario_bps, null);
    assert.equal(result.evaluation.cohort!.feed, "iex");
    const next = await readStockScreener({ ...query, after: page.next_cursor }, { sql, now });
    assert.equal(next.events[0]!.type, "data_hold", "filtered replay preserves event order and cursor");
    const absent = await readStockScreener({ alert_id: "stock_absent", after: "0" }, { sql, now });
    assert.equal(absent.recent.length, 0); assert.equal(absent.events.length, 0);
  } finally { await sql.end(); process.env = saved; }
});


function workerSql(initial: StockAlert | null = null, dueOutcomes = false) {
  let alert = initial, token = "", sequence = 0, barVersion = 0;
  const calls: Array<{ query: string; params: unknown[] }> = [];
  const bars: Array<{ symbol: string; bar: unknown; observed_at: Date }> = [];
  const handle = {
    begin: async (callback: (tx: Sql) => Promise<unknown>) => callback(handle as unknown as Sql),
    savepoint: async (callback: (tx: Sql) => Promise<unknown>) => callback(handle as unknown as Sql),
    unsafe: async (query: string, params: unknown[] = []) => {
      calls.push({ query, params });
      if (query.startsWith("insert into public.rarebird_stock_worker")) { token = String(params[1]); return [{ id: params[0], bar_version: barVersion }]; }
      if (query.startsWith("update public.rarebird_stock_worker set snapshot")) return [{ bar_version: ++barVersion }];
      if (query.startsWith("select lease_token")) return [{ lease_token: token }];
      if (query.startsWith("select record from public.rarebird_stock_alerts")) return dueOutcomes && alert ? [{ record: structuredClone(alert) }] : [];
      if (query.startsWith("select distinct on (symbol)")) return alert ? [{ record: structuredClone(alert) }] : [];
      if (query.startsWith("insert into public.rarebird_stock_alerts")) { alert = structuredClone(params[7]) as StockAlert; return []; }
      if (query.startsWith("insert into public.rarebird_stock_events")) return [{ sequence: String(++sequence) }];
      if (query.startsWith("select symbol,json_agg")) return [...new Set(bars.map(b => b.symbol))].map(symbol => ({ symbol,
        bars: bars.filter(b => b.symbol === symbol).map(b => {
          const bar = b.bar as StockBar;
          return [bar.time,bar.open,bar.high,bar.low,bar.close,bar.volume,b.observed_at.getTime()];
        }) }));
      if (query.startsWith("insert into public.rarebird_stock_bars")) {
        for (const row of params[1] as Array<{ symbol: string; bar: unknown; observed_at: number }>) bars.push({ symbol: row.symbol, bar: row.bar, observed_at: new Date(row.observed_at) });
      }
      return [];
    },
  };
  return { sql: handle as unknown as Sql, calls, bars, alert: () => alert, externalCommit: () => { barVersion++; } };
}

test("closed-session scans retain holds and expiry without repeating bar IO, unchanged alert writes or schema bootstrap", async () => {
  const saved = { ...process.env };
  try {
    configure(); delete process.env.RAREBIRD_STOCK_SCREENER_WEBHOOK_URL;
    let now = Date.parse("2026-11-25T16:00:00Z");
    const frame = stockFixture();
    const initial = evolveStockAlert(null, screenStock(frame, "NVDA", now), now, "iex", "stock_test").alert!;
    assert.ok(initial);
    const mock = workerSql(initial);
    frame.session_open = false;
    for (const asset of Object.values(frame.instruments)) asset.bars = [];
    const run = () => runStockScreener({ sql: mock.sql, frame: refresh(frame, now), now: () => now, deliver: false });
    assert.equal((await run()).events, 1);
    assert.equal(mock.alert()!.state, "data_hold");
    const writes = () => mock.calls.filter(call => call.query.startsWith("insert into public.rarebird_stock_alerts")).length;
    assert.equal(writes(), 1);
    now += 60000;
    assert.equal((await run()).events, 0);
    assert.equal(writes(), 1, "an unchanged held alert is not persisted again");
    const snapshots = mock.calls.filter(call => call.query.startsWith("update public.rarebird_stock_worker set snapshot"));
    const snapshot = snapshots.at(-1)!.params[2] as { at: string; session_open: boolean; coverage: Array<{ reason_code: string }> };
    assert.equal(snapshot.at, new Date(now).toISOString()); assert.equal(snapshot.session_open, false);
    assert.ok(snapshot.coverage.every(row => row.reason_code === "market_closed"));
    now = Date.parse(initial.expires_at);
    assert.equal((await run()).events, 1);
    assert.equal(mock.alert()!.state, "expired");
    assert.equal(mock.calls.filter(call => call.query === STOCK_SCREENER_SCHEMA).length, 1);
    assert.equal(mock.calls.filter(call => call.query.includes("select symbol,json_agg") || call.query.startsWith("insert into public.rarebird_stock_bars")).length, 0);
    assert.equal(mock.calls.filter(call => call.query.startsWith("insert into public.rarebird_stock_events")).length, 2, "hold and expiration remain journalled");
  } finally { process.env = saved; }
});

test("repeated stock frames persist only unseen first observations, never revised historical prices", async () => {
  const saved = { ...process.env };
  try {
    configure(); delete process.env.RAREBIRD_STOCK_SCREENER_WEBHOOK_URL;
    const frame = stockFixture(), now = Date.parse(frame.received_at), mock = workerSql();
    for (const asset of Object.values(frame.instruments)) asset.verified = false;
    const run = () => runStockScreener({ sql: mock.sql, frame, now: () => now, deliver: false });
    await run();
    const count = mock.bars.length, first = structuredClone(mock.bars[0]);
    assert.ok(count > 0);
    frame.instruments.NVDA!.bars[0]!.close *= 2;
    await run();
    assert.equal(mock.bars.length, count);
    assert.deepEqual(mock.bars[0], first);
    assert.equal(mock.calls.filter(call => call.query.startsWith("insert into public.rarebird_stock_bars")).length, 1);
  } finally { process.env = saved; }
});


test("persisted symbol watermarks retain old gaps until a late first observation fills them", async () => {
  const saved = { ...process.env };
  try {
    configure(); delete process.env.RAREBIRD_STOCK_SCREENER_WEBHOOK_URL;
    const frame = stockFixture(), now = Date.parse(frame.received_at), mock = workerSql();
    for (const asset of Object.values(frame.instruments)) asset.verified = false;
    const late = frame.instruments.NVDA!.bars.splice(30, 1)[0]!;
    const run = () => runStockScreener({ sql: mock.sql, frame, now: () => now, deliver: false });
    const watermark = () => (mock.calls.filter(call => call.query.startsWith("update public.rarebird_stock_worker set snapshot")).at(-1)!.params[2] as {
      bar_watermarks: { feed: string; symbols: Record<string, { missing: number | null; latest: number }> };
    }).bar_watermarks;
    await run();
    assert.equal(watermark().feed, "iex");
    assert.equal(watermark().symbols.NVDA!.missing, late.time);
    assert.equal(watermark().symbols.AAPL!.missing, null, "one missing symbol-minute does not corrupt peer progress");
    const count = mock.bars.length;
    frame.instruments.NVDA!.bars = [late];
    await run();
    assert.equal(mock.bars.length, count + 1);
    assert.equal(watermark().symbols.NVDA!.missing, null);
    const persisted = mock.bars.find(row => row.symbol === "NVDA" && (row.bar as { time: number }).time === late.time)!;
    assert.equal(persisted.observed_at.getTime(), now, "backfilling never claims the bar was observed earlier");
  } finally { process.env = saved; }
});

test("a closed-session clock-only scan still hydrates due outcomes from timely persisted final bars", async () => {
  const saved = { ...process.env };
  try {
    configure(); delete process.env.RAREBIRD_STOCK_SCREENER_WEBHOOK_URL;
    const frame = stockFixture(), issued = Date.parse(frame.received_at);
    const initial = evolveStockAlert(null, screenStock(frame, "NVDA", issued), issued, "iex", "stock_final_close").alert!;
    const now = issued + 15 * 60000, mock = workerSql(initial, true);
    for (const [symbol, close] of [["NVDA", initial.reference.price * 1.01], ["SPY", initial.reference.benchmark_price]] as const) {
      mock.bars.push({ symbol, observed_at: new Date(now), bar: { time: now - 60000, open: close, high: close, low: close, close, volume: 100 } });
    }
    frame.session_open = false;
    for (const asset of Object.values(frame.instruments)) asset.bars = [];
    const result = await runStockScreener({ sql: mock.sql, frame: refresh(frame, now), now: () => now, deliver: false });
    assert.equal(result.events, 2, "measurement and expiration both remain durable lifecycle events");
    assert.equal(mock.alert()!.outcomes[0]!.status, "observed");
    assert.equal(mock.alert()!.state, "expired");
    assert.equal(mock.calls.filter(call => call.query.startsWith("select symbol,json_agg")).length, 1);
  } finally { process.env = saved; }
});


test("unchanged closed snapshots use the durable heartbeat for freshness without masking stale holds", async () => {
  const saved = { ...process.env };
  try {
    configure(); delete process.env.RAREBIRD_STOCK_SCREENER_WEBHOOK_URL;
    const now = Date.parse("2026-11-25T22:00:00Z"), snapshotAt = new Date(now - 3600000).toISOString();
    const sql = { unsafe: async (query: string) => query.startsWith("select snapshot,last_error,last_scan_at")
      ? [{ snapshot: { at: snapshotAt, mode: "scheduled", session_open: false, coverage: [{ symbol: "NVDA", state: "data_hold", reason_code: "market_closed", baseline: null, metrics: null }] }, last_scan_at: new Date(now), last_error: null }]
      : [] } as unknown as Sql;
    const fresh = await readStockScreener({}, { sql, now });
    assert.equal(fresh.status, "market_closed"); assert.equal(fresh.source.last_scan_at, new Date(now).toISOString());
    assert.equal(fresh.coverage[0]!.reason_code, "market_closed");
    const stale = await readStockScreener({}, { sql, now: now + 90001 });
    assert.equal(stale.status, "data_hold"); assert.ok(stale.coverage.every(row => row.reason_code === "stale_market"));
  } finally { process.env = saved; }
});


test("warm stock scans reuse committed bars, but another worker commit reloads its late evidence", async () => {
  const saved = { ...process.env };
  process.env.STOCK_SCREENER_FEED = "iex";
  try {
    const mock = workerSql();
    const frame = stockFixture();
    const now = Date.parse(frame.received_at);
    const late = frame.instruments.NVDA!.bars.splice(30,1)[0]!;
    await runStockScreener({ sql: mock.sql, frame, now: () => now, deliver: false });
    const reads = () => mock.calls.filter(c => c.query.startsWith("select symbol,json_agg")).length;
    assert.equal(reads(), 1);
    const snapshot = () => mock.calls.filter(c => c.query.startsWith("update public.rarebird_stock_worker set snapshot")).at(-1)!.params[2] as { coverage: unknown };
    const first = structuredClone(snapshot().coverage);
    await runStockScreener({ sql: mock.sql, frame, now: () => now, deliver: false });
    assert.equal(reads(), 1, "no second full-window database transfer on a committed warm scan");
    assert.deepEqual(snapshot().coverage, first);
    // Simulate a different leased worker committing a previously missing bar.
    mock.bars.push({ symbol: "NVDA", bar: { ...late }, observed_at: new Date(now) });
    mock.externalCommit();
    await runStockScreener({ sql: mock.sql, frame, now: () => now, deliver: false });
    assert.equal(reads(), 2, "a durable version change always reloads the database");
    const complete = snapshot().coverage as Array<{ symbol: string; baseline: { aligned_minutes: number } | null }>;
    assert.equal(complete.find(r => r.symbol === "NVDA")!.baseline!.aligned_minutes,66, "another worker's late first observation joins the baseline");
    // A cold handle has no cache even when it points at the same feed/version.
    const cold = workerSql();
    await runStockScreener({ sql: cold.sql, frame, now: () => now, deliver: false });
    assert.equal(cold.calls.filter(c => c.query.startsWith("select symbol,json_agg")).length, 1);
  } finally { process.env = saved; }
});
