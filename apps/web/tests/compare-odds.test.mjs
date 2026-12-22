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
const { comparableMarket, comparisonQuote, yesGap } = load("compare-odds");
const stamp = "2026-12-19T13:00:00Z", time = Date.parse(stamp);
const market = {
  id: "m", slug: "test-market", question: "Will it happen?", active: true, closed: false,
  end_date: "2026-12-19T17:00:00Z", price_change_1d: -.04,
  outcomes: [{ name: "Yes", price: .6205 }, { name: "No", price: .3795 }],
};

test("a gap requires a first-outcome Yes price and a complementary No price", () => {
  const [yes, no] = market.outcomes;
  assert.equal(comparableMarket(market), true);
  for (const outcomes of [[], [yes], [no, yes], [yes, no, no], [{ ...yes, name: "Home" }, no],
    [yes, { ...no, price: .4 }], [yes, { ...no, price: NaN }], [null, no]]) {
    assert.equal(comparableMarket({ ...market, outcomes }), false);
  }
});

test("comparison expires at snapshot age or market close and never infers missing 24h change", () => {
  assert.deepEqual(comparisonQuote(market, stamp, time), { cents: 62.05, change: -4, deadline: time + 300000 });
  for (const t of [time + 300000, time - 1, NaN]) assert.equal(comparisonQuote(market, stamp, t), null);
  assert.equal(comparisonQuote(market, "bad", time), null);
  const close = { ...market, end_date: new Date(time + 4000).toISOString() };
  assert.equal(comparisonQuote(close, stamp, time).deadline, time + 4000);
  assert.equal(comparisonQuote(close, stamp, time + 4000), null);
  assert.equal(comparisonQuote({ ...market, accepting_orders: false }, stamp, time), null);
  for (const change of [NaN, null, .9, -.9]) {
    assert.equal(comparisonQuote({ ...market, price_change_1d: change }, stamp, time).change, null);
  }
});

test("gaps are signed Polymarket minus entered Kalshi cents with no default quote", () => {
  for (const invalid of ["", " ", "—", "12e1", "+0", "-1", "100.01", "60¢", "3,2.1", "2.345", "."]) {
    assert.equal(yesGap(62, invalid), null);
  }
  assert.equal(yesGap(62, "57"), 5);
  assert.equal(yesGap(62.05, "62,05"), 0);
  assert.equal(yesGap(62.05, "62.06"), -.01);
  assert.equal(yesGap(0, "100"), -100);
  assert.equal(yesGap(100, "0"), 100);
  assert.equal(yesGap(NaN, "0"), null);
});

test("picks use the source clock and keep one open question per event, favoring a related report", () => {
  const { marketPicks } = load("market-picks");
  const second = { ...market, id:"second", question:"Another question?", slug:"second" };
  const sibling = { ...second, id:"sibling", slug:"sibling", question:"Another date?", event_slug:"second" };
  const snapshot = { generated_at: stamp, markets: [market, sibling, second, { ...market, id:"duplicate", slug:"duplicate" }] };
  const related = { kind:"polymarket", id:"polymarket:second", evidence:[{title:"Source"}], expiresAt:new Date(time+60000).toISOString() };
  const picks = marketPicks(snapshot,[related],time);
  assert.deepEqual(picks.map(item => item.market.id), ["second", "m"]);
  assert.equal(picks[0].report.title,"Source");
  assert.ok(marketPicks(snapshot,[related],time+60000).every(item => !item.report));
  for (const generated_at of [undefined, "invalid", new Date(time + 1).toISOString(), new Date(time - 300000).toISOString()]) {
    assert.deepEqual(marketPicks({ ...snapshot, generated_at },[],time),[]);
  }
  assert.deepEqual(marketPicks({ ...snapshot, polymarket:{status:"unavailable"} },[],time),[]);
});

test("settlement pair quote currencies do not imply related reporting", () => {
  const { predictionCandidates } = load("prediction-evidence");
  const tether = { beat_id:"crypto:usdt", report_id:"t", ticker:"USDT", label:"Tether", asset:"crypto" };
  const clause = "Resolves using the BTC/USDT close on Binance.";
  assert.deepEqual(predictionCandidates({ question:"Will Bitcoin reach $60k?", description:clause }, [tether]),[]);
  assert.deepEqual(predictionCandidates({ question:"Will USDT depeg?", description:clause }, [tether]), [tether]);
});
