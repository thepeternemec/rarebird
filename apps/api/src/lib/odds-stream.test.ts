import test from "node:test";
import assert from "node:assert/strict";
import { EventEmitter } from "node:events";
import { generateKeyPairSync, verify, constants } from "node:crypto";
import type WebSocket from "ws";
import type { ObjectStore } from "./blob-memory.js";
import { OddsRelay, kalshiHeaders, type StreamFrame } from "./odds-stream.js";

const start = Date.parse("2026-12-26T14:00:00Z");
const target = { symbol: "ETH" as const, condition: "0x" + "1".repeat(64), token: "123", ticker: "KXETH15M-26DEC260915-15" };
const window = { start, targets: [target] };
const poly = (at: number, ask = "0.66") => JSON.stringify({ event_type: "best_bid_ask", market: target.condition,
  asset_id: target.token, timestamp: String(at), best_bid: "0.61", best_ask: ask });
const kalshi = (at: number) => JSON.stringify({ type: "ticker", msg: { market_ticker: target.ticker, ts_ms: at,
  yes_bid_dollars: "0.5200", yes_ask_dollars: "0.5400", yes_bid_size_fp: "20.00", yes_ask_size_fp: "10.00" } });

test("Kalshi signs the exact websocket handshake server side with either supported key type", () => {
  for (const rsa of [false, true]) {
    const keys = rsa ? generateKeyPairSync("rsa", { modulusLength: 2048 }) : generateKeyPairSync("ed25519");
    const pem = keys.privateKey.export({ type: "pkcs8", format: "pem" }).toString();
    const headers = kalshiHeaders(start, { KALSHI_API_KEY_ID: "test-id", KALSHI_PRIVATE_KEY: pem.replaceAll("\n", "\\n") })!;
    assert.equal(headers["KALSHI-ACCESS-KEY"], "test-id");
    assert.equal(headers["KALSHI-ACCESS-TIMESTAMP"], String(start));
    const key = rsa ? { key: keys.publicKey, padding: constants.RSA_PKCS1_PSS_PADDING, saltLength: 32 } : keys.publicKey;
    assert.ok(verify(rsa ? "sha256" : null, Buffer.from(start + "GET/trade-api/ws/v2"), key,
      Buffer.from(headers["KALSHI-ACCESS-SIGNATURE"], "base64")));
    assert.ok(!JSON.stringify(headers).includes("PRIVATE KEY"));
  }
  assert.equal(kalshiHeaders(start, {}), null);
  assert.equal(kalshiHeaders(start, { KALSHI_API_KEY_ID: "a", KALSHI_PRIVATE_KEY: "invalid" }), null);
});

class Store implements ObjectStore {
  row: { text: string; etag: string } | null = null;
  writes = 0;
  async read() { return this.row; }
  async write(key: string, text: string, expected: string | null) {
    assert.equal(key, "rarebird/v1/crypto-stream.json");
    if (expected !== (this.row?.etag ?? null)) throw new Error("conflict");
    const etag = String(++this.writes);
    this.row = { text, etag };
    return etag;
  }
  async remove() { assert.fail(); }
}
class Socket extends EventEmitter {
  messages: string[] = [];
  readyState = 1;
  send(s: string) { this.messages.push(s); }
  terminate() { this.readyState = 3; }
}
function setup(store = new Store(), auth = true,
  sample: ConstructorParameters<typeof OddsRelay>[4] = async () => []) {
  const sockets = new Map<string, Socket>();
  const frames: (StreamFrame | "rotate" | "disconnect")[] = [];
  const relay = new OddsRelay(store, async () => window, (url, options) => {
    const host = new URL(url).hostname;
    assert.equal(!!options.headers, host === "external-api-ws.kalshi.com");
    assert.equal(sockets.has(host), false);
    const socket = new Socket();
    sockets.set(host, socket);
    return socket as unknown as WebSocket;
  }, () => auth ? { "KALSHI-ACCESS-KEY": "key", "KALSHI-ACCESS-TIMESTAMP": "0", "KALSHI-ACCESS-SIGNATURE": "stub" } : null, sample);
  const watch = (a: AbortController) => relay.join(a.signal, frame => frames.push(frame));
  return { store, sockets, frames, watch };
}

test("viewers share filtered sockets, coalesce bursts, reject stale data and stop after the last viewer", async t => {
  t.mock.timers.enable({ apis: ["Date","setInterval","setTimeout"], now: start + 3000 });
  const a = new AbortController(), b = new AbortController();
  const { sockets, store, watch, frames } = setup();
  assert.deepEqual(await Promise.all([watch(a), watch(b)]), [true, true]);
  assert.equal(store.writes, 1);
  assert.equal(sockets.size, 2);
  const p = sockets.get("ws-subscriptions-clob.polymarket.com")!, k = sockets.get("external-api-ws.kalshi.com")!;
  p.emit("open"); k.emit("open");
  assert.deepEqual(JSON.parse(p.messages[0]!).assets_ids, ["123"]);
  assert.deepEqual(JSON.parse(k.messages[0]!).params, { channels: ["ticker"], market_tickers: [target.ticker] });
  a.abort();
  assert.equal(k.readyState, 1);
  const stamp = Date.now();
  p.emit("message", poly(stamp - 5, "0.72"));
  p.emit("message", poly(stamp));
  p.emit("message", poly(stamp - 2, "0.70"));
  k.emit("message", kalshi(stamp));
  frames.length = 0;
  t.mock.timers.tick(1000);
  assert.equal(frames.length, 1);
  const last = () => (frames.at(-1) as StreamFrame).quotes[0]!;
  assert.deepEqual(last(), { symbol: "ETH", poly: { at: stamp, bid: 61, ask: 66 }, kalshi: { at: stamp, bid: 52, ask: 54 } });
  p.emit("message", poly(Date.now(), "0"));
  t.mock.timers.tick(1000);
  assert.equal(last().poly, null);
  p.emit("message", poly(Date.now() + 30000));
  t.mock.timers.tick(1000);
  assert.equal(last().poly, null);
  p.emit("message", poly(Date.now()));
  t.mock.timers.tick(1000);
  assert.equal(last().poly?.ask, 66);
  t.mock.timers.tick(2000);
  assert.equal(last().kalshi, null);
  assert.equal(store.writes, 1);
  b.abort();
  assert.equal(k.readyState, 3);
  assert.equal(p.readyState, 3);
});

test("one global stream lease, no Kalshi socket without auth, no session past quarter close", async t => {
  t.mock.timers.enable({ apis: ["Date","setInterval","setTimeout"], now: start + 895000 });
  const a = new AbortController(), b = new AbortController();
  const first = setup(new Store(), false), other = setup(first.store);
  assert.equal(await first.watch(a), true);
  assert.equal(await other.watch(b), false);
  assert.equal(other.sockets.size, 0);
  assert.equal(first.sockets.size, 1);
  const p = first.sockets.get("ws-subscriptions-clob.polymarket.com")!;
  p.emit("open");
  p.emit("message", poly(Date.now()));
  t.mock.timers.tick(1000);
  const frame = first.frames.at(-1) as StreamFrame;
  assert.equal(frame.polySocket, "streaming");
  assert.equal(frame.kalshiSocket, "offline");
  assert.equal(frame.kalshi, false);
  assert.equal(frame.quotes[0]!.kalshi, null);
  t.mock.timers.tick(4000);
  assert.equal(first.frames.at(-1), "rotate");
  assert.equal(p.readyState, 3);
  assert.equal(await other.watch(b), false);
});

test("abort before admission prevents a connection and duplicate delivery cannot reopen an exhausted minute", async t => {
  t.mock.timers.enable({ apis: ["Date","setInterval","setTimeout"], now: start + 3000 });
  const store = new Store(), canceled = new AbortController();
  canceled.abort();
  assert.equal(await setup(store).watch(canceled), false);
  assert.equal(store.writes, 0);
  for (const expected of [true, true, false]) {
    const client = new AbortController();
    assert.equal(await setup(store).watch(client), expected);
    client.abort();
    await Promise.resolve();
  }
});

test("losing a venue clears its quotes immediately and never leaves a live comparison running", async t => {
  t.mock.timers.enable({ apis: ["Date","setInterval","setTimeout"], now: start + 3000 });
  const reader = new AbortController();
  const { sockets, watch, frames } = setup();
  assert.ok(await watch(reader));
  const p = sockets.get("ws-subscriptions-clob.polymarket.com")!, k = sockets.get("external-api-ws.kalshi.com")!;
  p.emit("open"); k.emit("open");
  p.emit("message", poly(Date.now()));
  k.emit("message", kalshi(Date.now()));
  k.emit("error", new Error("credential rejected"));
  t.mock.timers.tick(1000);
  const latest = frames.at(-1) as StreamFrame;
  assert.equal(latest.kalshi, false);
  assert.equal(latest.quotes[0]?.kalshi, null);
  assert.equal(latest.quotes[0]?.poly?.ask, 66);
  p.emit("close");
  assert.equal(p.readyState, 3);
  reader.abort();
  const count = frames.length;
  t.mock.timers.tick(20000);
  assert.equal(frames.length, count);
});

test("a missing venue is sampled once per relay, while a healthy socket keeps streaming", async t => {
  t.mock.timers.enable({ apis: ["Date","setInterval","setTimeout"], now: start + 3000 });
  const a = new AbortController(), b = new AbortController(), calls: string[] = [];
  let active: AbortSignal | undefined;
  const { watch, sockets, frames } = setup(new Store(), false, async (venue, selected, signal) => {
    assert.equal(selected, window);
    active = signal;
    calls.push(venue);
    return [{ symbol: "ETH", at: Date.now(), bid: 54, ask: 56 }];
  });
  assert.ok(await watch(a));
  assert.ok(await watch(b));
  const p = sockets.get("ws-subscriptions-clob.polymarket.com")!;
  p.emit("open");
  const tick = async () => {
    p.emit("message", poly(Date.now()));
    t.mock.timers.tick(1000);
    await new Promise<void>(resolve => setImmediate(resolve));
    return frames.at(-1) as StreamFrame;
  };
  await tick();
  await tick();
  const frame = await tick();
  assert.deepEqual(calls, ["kalshi"]);
  assert.ok(frame.kalshi && frame.kalshiSampled && !frame.polySampled);
  assert.equal(frame.quotes[0]!.poly?.ask, 66);
  assert.equal(frame.quotes[0]!.kalshi?.ask, 56);
  a.abort();
  for (let i=0; i<5; i++) await tick();
  assert.deepEqual(calls, ["kalshi","kalshi"]);
  assert.ok(active && !active.aborted);
  b.abort();
  assert.ok(active.aborted);
  t.mock.timers.tick(20000);
  assert.equal(calls.length, 2);
});

test("socket silence switches to visible samples, then yields to verified newer ticks", async t => {
  t.mock.timers.enable({ apis: ["Date","setInterval","setTimeout"], now: start + 3000 });
  const a = new AbortController(), calls: string[] = [];
  const { watch, sockets, frames } = setup(new Store(), true, async venue => {
    calls.push(venue);
    return [{ symbol: "ETH", at: Date.now(), bid: 54, ask: 57 }];
  });
  assert.ok(await watch(a));
  const p = sockets.get("ws-subscriptions-clob.polymarket.com")!;
  const k = sockets.get("external-api-ws.kalshi.com")!;
  p.emit("open"); k.emit("open");
  for (let i=0; i<5; i++) {
    k.emit("message", kalshi(Date.now()));
    t.mock.timers.tick(1000);
    await new Promise<void>(resolve => setImmediate(resolve));
  }
  assert.deepEqual(calls, ["poly"]);
  const sampled = frames.at(-1) as StreamFrame;
  assert.ok(sampled.polySampled && !sampled.kalshiSampled);
  assert.equal(sampled.quotes[0]!.poly?.ask, 57);
  p.emit("message", poly(Date.now()));
  t.mock.timers.tick(1000);
  const resumed = frames.at(-1) as StreamFrame;
  assert.ok(!resumed.polySampled);
  assert.equal(resumed.quotes[0]!.poly?.ask, 66);
  a.abort();
});

test("public transport health distinguishes connection timeouts from empty books without forwarding errors", async t => {
  t.mock.timers.enable({ apis: ["Date","setInterval","setTimeout"], now: start + 3000 });
  const reader = new AbortController();
  const { watch, sockets, frames } = setup();
  assert.ok(await watch(reader));
  const latest = () => frames.at(-1) as StreamFrame;
  t.mock.timers.tick(1000);
  assert.equal(latest().polySocket, "connecting");
  sockets.get("ws-subscriptions-clob.polymarket.com")!.emit("error", new Error("Opening handshake has timed out"));
  const k = sockets.get("external-api-ws.kalshi.com")!;
  k.emit("open");
  k.emit("message", kalshi(Date.now() - 15000));
  t.mock.timers.tick(1000);
  assert.equal(latest().polySocket, "timeout");
  assert.equal(latest().kalshiSocket, "waiting");
  k.emit("error", new Error("Unexpected server response: 403 private details"));
  t.mock.timers.tick(1000);
  assert.equal(latest().kalshiSocket, "rejected");
  assert.doesNotMatch(JSON.stringify(frames), /private details|403|ACCESS-KEY/);
  reader.abort();
});
