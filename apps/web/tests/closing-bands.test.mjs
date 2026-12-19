import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import ts from "typescript";

function load(name) {
  const source = readFileSync(new URL("../lib/" + name + ".ts", import.meta.url), "utf8");
  const { outputText } = ts.transpileModule(source, { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 } });
  const result = {};
  new Function("exports", "require", outputText)(result, load);
  return result;
}
const { closingBands } = load("closing-bands");
const observedAt = "2026-12-19T13:04:36.554Z", now = Date.parse(observedAt) + 10_000;
const endsAt = "2026-12-19T17:00:00Z";
const description = 'This market will resolve to "Yes" if the Binance 1 minute candle for BTC/USDT closing at 12:00 in the ET timezone (noon) on the date specified in the title has a final "Close" price higher than the price specified in the title. Otherwise, this market will resolve to "No".';
function market(strike, yes, bid, ask) {
  return { id: String(strike), slug: "bitcoin-above-" + strike, event_slug: "bitcoin-above-on-december-19-2026",
    question: "Will the price of Bitcoin be above $" + strike.toLocaleString("en-US") + " on December 19?",
    active: true, closed: false, accepting_orders: true, archived: false, end_date: endsAt, description,
    resolution_source: "https://www.binance.com/en/trade/BTC_USDT", best_bid: bid, best_ask: ask,
    outcomes: [{ name: "Yes", price: yes }, { name: "No", price: 1 - yes }] };
}
const low = market(44000, .995, .994, .996), a = market(46000, .956, .953, .959), b = market(48000, .071, .069, .073);
const snapshot = (...markets) => ({ polymarket: { status: "ready", generated_at: observedAt }, markets });

test("pair adjacent noon strikes once, with separate settlement and quote deadlines", () => {
  const body = snapshot(b, a, low, { ...a });
  const copy = structuredClone(body);
  const bands = closingBands(body, now);
  assert.deepEqual(body, copy);
  assert.deepEqual(bands.map(row => [row.lower, row.upper]), [[46000, 48000], [44000, 46000]]);
  const row = bands[0];
  assert.equal(row.ticker, "BTC");
  assert.equal(row.lowerYes, .956);
  assert.equal(row.upperYes, .071);
  assert.equal(row.implied, .885);
  assert.equal(row.bid, .88);
  assert.equal(row.ask, .89);
  assert.equal(row.observedAt, observedAt);
  assert.equal(Date.parse(row.endsAt), Date.parse(endsAt));
  assert.equal(Date.parse(row.expiresAt), Date.parse(observedAt) + 300000);
  assert.equal(row.lowerHref, "/app/markets?venue=polymarket&contract=polymarket%3A46000&side=0#market-research");
  assert.match(row.upperHref, /contract=polymarket%3A48000&side=0#market-research/);
});

test("reject other resolution sources, event groups, ambiguous terms, and inconsistent strikes", () => {
  for (const patch of [
    { resolution_source: null }, { resolution_source: "https://example.test/other" }, { event_slug: null },
    { event_slug: "other-event" }, { question: b.question.replace("above", "below") },
    { question: b.question.replace("December 19", "December 18") }, { end_date: "2026-12-19T16:00:00Z" },
    { description: null }, { description: description.replace("higher than", "equal to or higher than") },
    { description: description.replace("BTC/USDT", "ETH/USDT") }, { description: description + " Alternate fallback." },
  ]) assert.deepEqual(closingBands(snapshot(a, { ...b, ...patch }), now), [], JSON.stringify(patch));
  assert.deepEqual(closingBands(snapshot(a, b, { ...b, id: "another" }), now), []);
  assert.deepEqual(closingBands(snapshot(a, b, { ...b, best_bid: .07 }), now), []);
});

test("never bridge a broken middle book or show crossed, nonbinary or too wide quotes", () => {
  for (const patch of [
    { best_bid: null }, { best_bid: 0 }, { best_ask: .05 }, { best_ask: .07 }, { best_ask: .15 },
    { active: false }, { closed: true }, { archived: true }, { accepting_orders: false },
    { outcomes: b.outcomes.slice().reverse() }, { outcomes: [{ name: "Yes", price: .071 }, { name: "No", price: .8 }] },
  ]) assert.deepEqual(closingBands(snapshot(a, { ...b, ...patch }), now), [], JSON.stringify(patch));
  assert.deepEqual(closingBands(snapshot(low, { ...a, best_ask: null }, b), now), []);
  assert.deepEqual(closingBands(snapshot({ ...a, question: a.question.replace("46,000", "50,000") }, b), now), []);
});

test("provider time governs freshness and a noon fixing can end a band early", () => {
  for (const body of [null, {}, snapshot(null, 5, {}, { event_slug: 5 }), { ...snapshot(a, b), polymarket: { status: "unavailable", generated_at: observedAt } }])
    assert.deepEqual(closingBands(body, now), []);
  const body = snapshot(a, b);
  for (const t of [NaN, Date.parse(observedAt) - 1, Date.parse(observedAt) + 300000]) assert.deepEqual(closingBands(body, t), []);
  body.polymarket.generated_at = "2026-12-19T16:59:00Z";
  assert.equal(Date.parse(closingBands(body, Date.parse(endsAt) - 1)[0].expiresAt), Date.parse(endsAt));
  assert.deepEqual(closingBands(body, Date.parse(endsAt)), []);
});

test("summer noon uses Eastern daylight time and missing provider clocks fail closed", () => {
  const summer = row => ({ ...row, question: row.question.replace("December", "July"),
    event_slug: "bitcoin-above-on-july-19-2026", end_date: "2026-07-19T16:00:00Z" });
  const markets = [summer(a), summer(b)];
  const generated_at = "2026-07-19T15:00:00Z", clock = Date.parse(generated_at);
  assert.equal(closingBands({ generated_at, markets }, clock).length, 1);
  for (const polymarket of [{ status: "ready" }, { status: "stale", generated_at }])
    assert.deepEqual(closingBands({ generated_at, markets, polymarket }, clock), []);
  const wrongHour = markets.map(m => ({ ...m, end_date: "2026-07-19T17:00:00Z" }));
  assert.deepEqual(closingBands({ generated_at, markets: wrongHour }, clock), []);
});
