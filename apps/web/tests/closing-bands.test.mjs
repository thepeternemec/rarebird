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
const { closingBands, hourlyStrikes } = load("closing-bands");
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

const sourceAt = "2026-12-19T13:02:17.609564Z";
const current = { ...a, updated_at: sourceAt, price_change_1h: -.0135 };

test("single hourly strike uses the source clock and converts dollar changes to signed percentage points", () => {
  const exact = snapshot(current);
  const copy = structuredClone(exact);
  assert.deepEqual(hourlyStrikes(exact, now), [{
    ticker: "BTC", id: "46000", strike: 46000, endsAt, observedAt: sourceAt,
    yes: 95.6, changePp: -1.35, bid: 95.3, ask: 95.9,
    href: "/app/markets?venue=polymarket&contract=polymarket%3A46000&side=0#market-research",
  }]);
  assert.deepEqual(exact, copy);
  assert.equal(hourlyStrikes(snapshot({ ...current, price_change_1h: 0 }), now)[0].changePp, 0);
  assert.equal(hourlyStrikes(snapshot({ ...current, price_change_1h: .051 }), now)[0].changePp, 5.1);
  assert.deepEqual(closingBands(exact, now), []);
});

test("reject invalid hourly moves, missing source clocks, ambiguous books and repeated IDs or strikes", () => {
  for (const patch of [
    { price_change_1h: undefined, price_change_1d: .07 }, { price_change_1h: null }, { price_change_1h: NaN },
    { price_change_1h: "0" }, { price_change_1h: Infinity }, { price_change_1h: -.1 }, { price_change_1h: .97 },
    { updated_at: null }, { updated_at: undefined }, { updated_at: "invalid" }, { updated_at: new Date(now + 1).toISOString() },
    { updated_at: new Date(now - 600000).toISOString() }, { best_bid: NaN }, { best_ask: null }, { best_bid: current.best_ask },
    { best_ask: .955 }, { best_bid: .958 }, { closed: true }, { accepting_orders: false }, { active: null },
    { outcomes: [...current.outcomes].reverse() }, { resolution_source: null }, { description: "different rule" },
    { end_date: "2026-12-19T16:00:00Z" }, { event_slug: null },
  ]) assert.deepEqual(hourlyStrikes(snapshot({ ...current, ...patch }), now), [], JSON.stringify(patch));
  for (const repeat of [{}, { id: "other" }, { price_change_1h: .01 }, { best_bid: .952 }, { question: b.question },
    { question: "Unrelated market reusing ID" }])
    assert.deepEqual(hourlyStrikes(snapshot(current, { ...current, ...repeat }), now), []);
  for (const t of [NaN, Date.parse(observedAt) - 1, Date.parse(observedAt) + 300000])
    assert.deepEqual(hourlyStrikes(snapshot(current), t), []);
  assert.deepEqual(hourlyStrikes({ ...snapshot(current), polymarket: { status: "unavailable", generated_at: observedAt } }, now), []);
});

test("a fresh fetch cannot revive a stale Gamma market or overstate the freshness of a two-leg band", () => {
  const old = new Date(now - 590000).toISOString();
  const body = snapshot(current, { ...b, updated_at: old });
  const result = closingBands(body, now);
  assert.equal(result[0].observedAt, old);
  assert.equal(Date.parse(result[0].expiresAt), Date.parse(old) + 600000);
  assert.deepEqual(closingBands(body, now + 10000), []);
  for (const updated_at of ["2026-12-19T10:00:00Z", "bad", new Date(now + 1).toISOString()])
    assert.deepEqual(closingBands(snapshot(current, { ...b, updated_at }), now), []);
});

test("one existing Gamma read maps hourly moves, including zero, without substituting daily changes", async () => {
  const source = readFileSync(new URL("../app/api/markets/route.ts", import.meta.url), "utf8");
  const { outputText } = ts.transpileModule(source, { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 } });
  const result = {};
  let reads = 0;
  const gamma = async () => {
    reads++;
    return { ok: true, json: async () => [0, "-0.0135", undefined, null, " "].map((oneHourPriceChange, i) => ({
      id: String(i), question: "Test", outcomes: ["Yes", "No"], outcomePrices: [.5, .5],
      updatedAt: sourceAt, oneDayPriceChange: .09, oneHourPriceChange,
    })) };
  };
  new Function("exports", "require", "fetch", outputText)(result, name => {
    if (name.endsWith("/deployment-mode.json")) return { default: { kalshi: true } };
    if (name === "next/server") return { NextResponse: { json: body => body } };
    if (name === "@/lib/home-polymarket") return load("home-polymarket");
    assert.fail("Unexpected dependency " + name);
  }, gamma);
  const { markets } = await result.GET(new Request("https://example.test/api/markets"));
  assert.equal(reads, 1);
  assert.deepEqual(markets.map(row => row.price_change_1h), [0, -.0135, null, null, null]);
  assert.ok(markets.every(row => row.updated_at === sourceAt));
});

test("a real-time closing range works without a rolling change and identifies the nearer contract", () => {
  const {marketReactions}=load("market-reactions");
  const stamp=Date.parse(sourceAt);
  const position={ticker:"BTC",id:"btc",minutes:60,observed:stamp,interest:0,price:.15,
    values:[{at:stamp-3600000,price:47200,contracts:200},{at:stamp,price:47270,contracts:200}]};
  const lower={...a,updated_at:sourceAt}, upper={...b,updated_at:sourceAt};
  const reaction=(...legs)=>marketReactions([position],null,snapshot(...legs),[],now)[0];
  const r=reaction(lower,upper);
  assert.equal(r.kind,"range");
  assert.equal(r.quote.strike,48000);
  assert.equal(r.quote.band.implied,.885);
  assert.equal(r.quote.points,null);
  assert.equal(reaction(lower,{...upper,updated_at:new Date(stamp-60100).toISOString()}),undefined);
  assert.equal(reaction(lower,upper,lower),undefined);
  assert.equal(reaction(lower,{...upper,resolution_source:"other"}),undefined);
  const aligned=reaction({...upper,price_change_1h:-.04});
  assert.equal(aligned.kind,"split");
  assert.equal(aligned.quote.points,-4);
  position.minutes=20;
  position.values[0].at=stamp-1200000;
  assert.equal(reaction({...upper,price_change_1h:-.04}).quote.points,null);
});
