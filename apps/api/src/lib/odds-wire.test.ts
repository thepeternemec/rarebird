import assert from "node:assert/strict";
import { test } from "node:test";
import { parseKalshiTick, parsePolyTick } from "./odds-wire.js";

const at = 1797609900001;
const eth = { symbol: "ETH", ticker: "KXETH15M-26DEC251645-45", token: "123", condition: "0x" + "1".repeat(64) };
const sol = { symbol: "SOL", ticker: "KXSOL15M-26DEC251645-45", token: "789", condition: "0x" + "2".repeat(64) };
const targets = [eth, sol];
const clear = { symbol: "ETH", at, bid: 0, ask: 0 };
const msg = { market_ticker: eth.ticker, ts_ms: at, ts: 1797609900, price_dollars: "0.4500",
  yes_bid_dollars: "0.4510", yes_ask_dollars: "0.4700", yes_bid_size_fp: "1.20", yes_ask_size_fp: "0.50" };
const ticker = (patch: object) => parseKalshiTick(JSON.stringify({
  type: "ticker", sid: 11, sending_ts_ms: at + 123, msg: { ...msg, ...patch },
}), targets);
const top = { event_type: "best_bid_ask", market: eth.condition, asset_id: eth.token,
  best_bid: "0.29", best_ask: "0.293", timestamp: String(at) };
const book = { event_type: "book", asset_id: sol.token, market: sol.condition, timestamp: String(at - 1),
  bids: [{ price: "0.08", size: "1" }, { price: "0.09", size: "2" }],
  asks: [{ price: "0.98", size: "3" }, { price: "0.99", size: "4" }] };
const poly = (value: unknown) => parsePolyTick(JSON.stringify(value), targets);

test("Kalshi uses the matching ticker's quoted prices and exchange time, never last trade or sending time", () => {
  assert.deepEqual(ticker({}), [{ symbol: "ETH", at, bid: 45.1, ask: 47 }]);
  assert.deepEqual(ticker({ market_ticker: "KXETH15M-26DEC251700-00" }), []);
  assert.deepEqual(parseKalshiTick(JSON.stringify({ type: "trade", msg }), targets), []);
});

test("Kalshi clears one-sided, zero-size, invalid or crossed quotes", () => {
  for (const patch of [{ yes_ask_size_fp: "0.00" }, { yes_bid_size_fp: undefined }, { yes_bid_dollars: null },
    { yes_bid_dollars: "0.4700" }, { yes_ask_dollars: "0.4200" }, { yes_bid_dollars: "1e-2" }]) {
    assert.deepEqual(ticker(patch), [clear]);
  }
});

test("Polymarket initial books select the best levels on each side alongside top-of-book ticks", () => {
  assert.deepEqual(poly([book, top]), [{ symbol: "SOL", at: at - 1, bid: 9, ask: 98 },
    { symbol: "ETH", at, bid: 29, ask: 29.3 }]);
  assert.deepEqual(poly({ ...book, bids: [] }), [{ ...clear, symbol: "SOL", at: at - 1 }]);
  assert.deepEqual(poly({ ...book, asks: [{ price: "0.55", size: "0" }] }), [{ ...clear, symbol: "SOL", at: at - 1 }]);
});

test("Polymarket never uses another token or the changed level as the current quote", () => {
  const change = { asset_id: eth.token, price: "0.10", size: "0", side: "BUY", best_bid: "0.21", best_ask: "0.25" };
  assert.deepEqual(poly({ event_type: "price_change", timestamp: String(at), market: eth.condition,
    price_changes: [{ ...change, asset_id: "456" }, change] }), [{ symbol: "ETH", at, bid: 21, ask: 25 }]);
  for (const patch of [{ asset_id: sol.token }, { market: sol.condition }, { market: undefined }, { event_type: "last_trade_price" }]) {
    assert.deepEqual(poly({ ...top, ...patch }), []);
  }
});

test("Polymarket clears invalid or resolved books instead of retaining the last ask", () => {
  for (const patch of [{ best_bid: "0" }, { best_ask: "1.00" }, { best_ask: "0.20" },
    { best_ask: null }, { best_bid: "-0.29" }, { best_bid: "0.12x" }]) {
    assert.deepEqual(poly({ ...top, ...patch }), [clear]);
  }
  assert.deepEqual(poly({ event_type: "market_resolved", market: eth.condition, timestamp: String(at) }), [clear]);
});

test("missing and second-resolution timestamps cannot acquire a fresh observation time", () => {
  for (const value of [undefined, null, 0, 1797609900, "1797609900001.1"]) {
    assert.deepEqual(ticker({ ts_ms: value }), [{ ...clear, at: 0 }]);
    assert.deepEqual(poly({ ...top, timestamp: value }), [{ ...clear, at: 0 }]);
  }
});

test("unrelated and malformed frames are ignored", () => {
  for (const text of ["PONG", "{}", "bad", "null", "[]", "[null]", '{"type":"ticker","msg":null}']) {
    assert.deepEqual(parsePolyTick(text, targets), []);
    assert.deepEqual(parseKalshiTick(text, targets), []);
  }
});
