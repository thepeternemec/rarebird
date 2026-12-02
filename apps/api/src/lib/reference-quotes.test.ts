import assert from "node:assert/strict";
import { test } from "node:test";
import { referenceQuoteFromYahoo, referenceQuotes, REFERENCE_SYMBOLS } from "./reference-quotes.js";

const yahooMeta = (price: number, change: number = 0.4) => ({
  chart: { result: [{ meta: { regularMarketPrice: price, regularMarketChangePercent: change, regularMarketTime: 1_796_000_000, currency: "USD", longName: "S&P 500", shortName: "S&P 500" } }], error: null },
});

test("a Yahoo chart meta becomes an indicative reference quote", () => {
  const entry = REFERENCE_SYMBOLS.find(e => e.ticker === "SP500")!;
  const quote = referenceQuoteFromYahoo(entry, yahooMeta(7404.2, 0.81));
  assert.equal(quote.ticker, "SP500");
  assert.equal(quote.asset, "index");
  assert.equal(quote.price, 7404.2);
  assert.equal(quote.change_percent, 0.81);
  assert.equal(quote.currency, "USD");
  assert.equal(quote.indicative, true);
  assert.equal(quote.name, "S&P 500");
});

test("a missing or non-finite price is not a quote", () => {
  const entry = REFERENCE_SYMBOLS.find(e => e.ticker === "GLD")!;
  assert.throws(() => referenceQuoteFromYahoo(entry, { chart: { result: [{ meta: {} }], error: null } }), /no quote/);
});

test("referenceQuotes returns quotes and per-symbol failures independently", async () => {
  const fetchImpl = (async (url: string) => {
    if (url.includes("GSPC")) {
      return new Response(JSON.stringify(yahooMeta(7404.2)), { status: 200, headers: { "content-type": "application/json" } });
    }
    return new Response(JSON.stringify({ chart: { result: null, error: { code: "Not Found", description: "No data found" } } }), { status: 200, headers: { "content-type": "application/json" } });
  }) as unknown as typeof fetch;

  const payload = await referenceQuotes(["SP500", "GLD"], fetchImpl);
  assert.equal(payload.source, "Yahoo Finance");
  assert.equal(payload.quotes.length, 1);
  assert.equal(payload.quotes[0]!.ticker, "SP500");
  assert.equal(payload.failed.length, 1);
  assert.equal(payload.failed[0]!.ticker, "GLD");
  assert.match(payload.failed[0]!.error, /No data found/);
});

test("every reference symbol is unique and tied to an added asset class", () => {
  const tickers = new Set(REFERENCE_SYMBOLS.map(e => e.ticker));
  assert.equal(tickers.size, REFERENCE_SYMBOLS.length);
  for (const entry of REFERENCE_SYMBOLS) {
    assert.ok(["index", "commodity", "bond", "etf"].includes(entry.asset), entry.ticker);
    assert.ok(entry.yahoo, entry.ticker);
  }
});
