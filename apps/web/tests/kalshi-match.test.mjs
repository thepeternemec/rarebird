import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { createHash } from "node:crypto";
import ts from "typescript";

function load(name) {
  if (name === "@rarebird/api") return load("../../api/src/lib/kalshi-targets");
  if (name === "node:crypto") return { createHash };
  const source = readFileSync(new URL("../lib/" + name + ".ts", import.meta.url), "utf8");
  const { outputText } = ts.transpileModule(source, { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 } });
  const result = {};
  new Function("exports", "require", outputText)(result, load);
  return result;
}
const { matchKalshi, joinMarketPages } = load("kalshi-match");
const { pairedOdds } = load("paired-odds");
const { marketPicks } = load("market-picks");
const stamp = "2026-12-19T13:00:00Z", time = Date.parse(stamp);
const at = offset => new Date(time + offset).toISOString();
const m = {
  id: "p", slug: "test-market", question: "Will the index be above $100?", active: true, closed: false,
  end_date: at(7200000), best_bid: .49, best_ask: .5112, accepting_orders: true, archived: false,
  description: 'This market will resolve to "Yes" if the 15:00 UTC index fixing exceeds $100 according to Test Index.',
  outcomes: [{ name: "Yes", price: .50 }, { name: "No", price: .50 }],
};
const k = { ticker: "KXINDEX-26-T100", event_ticker: "KXINDEX-26", title: "The index be above $100?", yes_sub_title: "Above $100",
  rules_primary: "If the 15:00 UTC index fixing exceeds $100 according to Test Index, then the market resolves to Yes.",
  rules_secondary: "", yes_ask: 53.29, yes_bid: 51, observed_at: at(-61000), valid_until: at(600000),
  close_time: m.end_date, href: "https://kalshi.com/markets/kxindex/index/kxindex-26" };
const join = (market = m, row = k) => matchKalshi([market], [row], stamp, time)[0];

test("unique matching uses both Yes asks, not the midpoint or last trade, and preserves input", () => {
  const match = join(), pair = pairedOdds(match, stamp, time);
  assert.equal(pair.gap, -2.17);
  assert.equal(pair.polyAsk, 51.12);
  assert.equal(pair.kalshiAsk, 53.29);
  assert.equal(pair.deadline, time + 300000);
  assert.equal(pair.ruleNote, null);
  assert.ok(!m.kalshi_match);
  assert.equal(pairedOdds(join(m, { ...k, yes_ask: 51.12 }), stamp, time).gap, 0);
  assert.equal(pairedOdds(join(m, { ...k, yes_bid: 44, yes_ask: 45 }), stamp, time).gap, 6.12);
  const picks = marketPicks({ generated_at: stamp, markets: [{ ...m, id: "other", question: "Other?", price_change_1d: .3 }, match] }, [], time);
  assert.equal(picks[0].pair.gap, -2.17);
});

test("reject similar titles, different settlement terms, opposite sides, missing data and ambiguous buckets", () => {
  for (const patch of [
    { yes_sub_title: "Below $100" }, { close_time: at(7201000) }, { title: "The index be above $200?" },
    { rules_primary: k.rules_primary.replace("exceeds", "equals or exceeds") },
    { rules_primary: k.rules_primary.replace("Test Index", "Second Index") },
    { rules_secondary: "If delayed, this resolves to No." }, { yes_ask: 0 }, { yes_bid: 54 },
    { href: "https://kalshi.com.invalid/" }, { observed_at: at(1) }, { observed_at: at(-300001) },
  ]) assert.equal(join(m, { ...k, ...patch }).kalshi_match, undefined);
  for (const patch of [
    { updated_at: at(-610000) }, { updated_at: at(1) }, { description: null }, { resolution_source: "other" }, { outcomes: [...m.outcomes].reverse() }, { best_ask: null },
    { closed: true }, { accepting_orders: false }, { best_bid: 0 }, { best_ask: .49 }, { best_ask: 1 },
  ]) assert.equal(join({ ...m, ...patch }).kalshi_match, undefined);
  assert.ok(!matchKalshi([m, { ...m, id: "p2" }], [k], stamp, time).some(r => r.kalshi_match));
  assert.ok(!matchKalshi([m], [k, { ...k, ticker: "KXINDEX-26-T101" }], stamp, time)[0].kalshi_match);
});

test("both quote deadlines are enforced even after a comparison opens", () => {
  const match = join();
  assert.ok(pairedOdds(match, stamp, time + 299999));
  assert.equal(pairedOdds(match, stamp, time + 300000), null);
  assert.equal(pairedOdds(match, at(1), time), null);
  assert.equal(pairedOdds(join(m, { ...k, valid_until: at(2000) }), stamp, time + 2000), null);
  assert.equal(pairedOdds(match, stamp, NaN), null);
});

test("unreviewed or wider Fed contracts cannot match from titles and dates", () => {
  const fed = { ...m, question: "Will the Fed increase interest rates by 25 bps after the January 2027 meeting?",
    end_date: "2027-01-28T04:59:00Z", resolution_source: "https://www.federalreserve.gov/monetarypolicy/fomccalendars.htm",
    description: "Meeting scheduled for January 26-27, 2027 according to new terms." };
  const outcome = { ...k, title: "Will the Federal Reserve Hike rates by 25bps at their January 2027 meeting?",
    ticker: "KXFEDDECISION-27JAN-H25", event_ticker: "KXFEDDECISION-27JAN", yes_sub_title: "Hike 25bps",
    close_time: "2027-01-27T18:59:00Z", rules_primary: "If the Federal Reserve does a Hike of 25bps on January 27, 2027, then the market resolves to Yes." };
  assert.ok(!join(fed, outcome).kalshi_match);
  assert.ok(!join({ ...fed, question: fed.question.replace("25 bps", "50+ bps") }, { ...outcome, yes_sub_title: "Hike >25bps" }).kalshi_match);
});

test("the targeted page joins once and keeps the original quote time across multiple cached sources", () => {
  const other = { ...m, question: "Some other market?", id: "p2", slug: "p2" };
  const page = joinMarketPages([other, m], at(-120000), [{ ...m, best_ask: .55 }], stamp, [k], time);
  assert.equal(page.length, 2);
  assert.equal(page[1].best_ask, .55);
  const pair = pairedOdds(page[1], at(-120000), time);
  assert.equal(pair.gap, 1.71);
  assert.equal(pair.polyObservedAt, stamp);
  assert.equal(pairedOdds(page[1], stamp, time + 300000), null);
  const freshMain = joinMarketPages([m], stamp, [{ ...m, best_ask: .55 }], at(-200000), [k], time);
  assert.equal(freshMain[0].best_ask, m.best_ask);
  for (const extra of [[m, m], [{ ...m, description: "Different rules" }], [{ ...m, slug: "wrong-team" }]]) {
    assert.ok(!joinMarketPages([m], stamp, extra, stamp, [k], time)[0].kalshi_match);
  }
  assert.equal(joinMarketPages([other], stamp, [m], at(-310000), [k], time).length, 1);
  const crowded = Array.from({length: 200}, (_, i) => ({...other, id:"crowd"+i}));
  const full = joinMarketPages(crowded, stamp, [m], stamp, [k], time);
  assert.equal(full.length, 200);
  assert.equal(full[0].kalshi_match.ticker, k.ticker);
});

test("curated outcomes fail closed on unrelated, missing or unreviewed settlement rules", () => {
  const nba = { ...k, ticker: "KXNBA-27-BOS", event_ticker: "KXNBA-27" };
  assert.ok(!join(m, nba).kalshi_match);
  assert.ok(!join({ ...m, id: "2243297" }).kalshi_match);
  assert.ok(!join({ ...m, id: "561974" }, { ...k, ticker: "KXPRESNOMD-28-GN", event_ticker: "KXPRESNOMD-28" }).kalshi_match);
});
