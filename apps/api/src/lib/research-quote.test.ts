import assert from "node:assert/strict";
import { test } from "node:test";
import { SEED_BEATS, type ResearchAsset, type ResearchEvidence } from "@rarebird/contracts";
import { isReferenceQuoteQuestion, referenceQuoteAnswer, currentReferenceQuotes } from "./research-quote.js";

const asset: ResearchAsset = { beat_id: "b_06c91290de1c", label: "Bitcoin", ticker: "BTC", asset: "crypto",
  news_status: "fresh", market_status: "fresh", coverage_truncated: false, reports_scanned: 0, limitations: [] };
const quote: ResearchEvidence = { id: "quote:" + asset.beat_id, beat_id: asset.beat_id, kind: "measurement",
  text: "Bitcoin reference price: USD 75636.15.", source: "CoinGecko", url: "https://coingecko.com",
  observed_at: "2026-11-07T23:00:00.000Z", freshness: "fresh" };

test("current quote reads preserve values, attribution and time without model generation", () => {
  assert.equal(isReferenceQuoteQuestion("What is Bitcoin’s current reference price?"), true);
  assert.equal(isReferenceQuoteQuestion("What are the current prices for Bitcoin and Ethereum?"), true);
  const answer = referenceQuoteAnswer([asset], [quote], Date.parse(quote.observed_at) + 1000)!;
  assert.ok(answer.answer.includes("USD 75636.15"));
  assert.ok(!answer.answer.includes("CoinGecko"), "source attribution is available in requested evidence");
  assert.ok(answer.answer.includes("7 Nov 2026"));
  assert.ok(answer.answer.includes("UTC"));
  assert.equal(answer.reasoning[0]!.claim, quote.text);
  assert.equal(referenceQuoteAnswer([asset], [{ ...quote, freshness: "stale" }]), null);
  assert.equal(referenceQuoteAnswer([asset], [{ ...quote, id: "news:test", kind: "report" }]), null);
});

test("price reasoning, history and forecasts do not take the current-quote shortcut", () => {
  for (const question of ["Why is Bitcoin’s price moving?", "Compare AMD and NVIDIA price risk", "What was Bitcoin’s price yesterday?", "What price target could Bitcoin reach?", "What news affects the Bitcoin price?", "Should I buy Bitcoin at this price?", "Could Bitcoin’s price go higher?", "What is Bitcoin’s price and volume?", "What is Bitcoin’s price and liquidity?"]) {
    assert.equal(isReferenceQuoteQuestion(question), false, question);
  }
});

test("ordinary stock/share and trading-at requests select the quote task", () => {
  for (const question of [
    "Give me NVDA's current stock price.", "What is NVIDIA's share price?", "What is NVDA’s current price per share?", "How much is NVDA trading at right now?",
    "What is NVDA stock trading at?", "Show current stock prices for Apple and NVIDIA", "What is the midpoint for Bitcoin?",
  ]) assert.equal(isReferenceQuoteQuestion(question), true, question);
  for (const question of ["Why is NVDA stock trading at a lower price?", "What will NVDA's stock price be tomorrow?", "What is Apple's share price target?", "Is NVIDIA's stock price too high?", "What was NVDA trading at yesterday?"])
    assert.equal(isReferenceQuoteQuestion(question), false, question);
});

test("current price selection rejects stale/future clocks and cannot substitute tokenized shares", () => {
  const now = Date.parse(quote.observed_at), equity = { ...asset, ...SEED_BEATS.find(item => item.ticker === "NVDA")!, asset: "equity" as const };
  const primary = { ...quote, beat_id: equity.beat_id, id: "quote:" + equity.beat_id };
  const venue = { ...primary, id: "venue-quote:" + equity.beat_id, text: "NVDAX tokenized venue reference mid: USD 999." };
  assert.deepEqual(currentReferenceQuotes([equity], [venue], now), []);
  assert.deepEqual(currentReferenceQuotes([equity], [venue, primary], now), [primary]);
  for (const observed_at of [new Date(now - 600001).toISOString(), new Date(now + 1).toISOString(), "invalid"])
    assert.deepEqual(currentReferenceQuotes([equity], [{ ...primary, observed_at }], now), []);
  assert.equal(referenceQuoteAnswer([asset], [quote], now + 600001), null);
});
