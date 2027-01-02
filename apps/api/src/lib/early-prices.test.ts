import assert from "node:assert/strict";
import { test } from "node:test";
import { applyPrices, earlyCandidate, priceTargets, sessionMinute } from "./early-prices.js";
import { makeReport } from "./matching.js";
import { emptyMemory } from "./memory.js";
import { buildFeed } from "./signals.js";

test("scheduled price and AI checks follow New York hours and skip NYSE holidays", () => {
  for (const [stamp, expected] of [
    ["2027-01-01T14:30Z", -1],
    ["2027-01-04T14:29Z", -1],
    ["2027-01-04T14:30Z", 0],
    ["2027-01-04T20:59Z", 389],
    ["2027-01-04T21:00Z", -1],
    ["2027-03-15T13:30Z", 0],
    ["2027-03-15T20:00Z", -1],
    ["2027-06-18T15:00Z", -1],
    ["2027-12-31T16:00Z", 90],
    ["2028-04-14T15:00Z", -1],
    ["2029-11-22T16:00Z", -1],
    ["2030-01-02T14:30Z", 0],
  ] as const)
    assert.equal(sessionMinute(Date.parse(stamp)), expected, stamp);
});

test("short NYSE sessions end at 13:00 New York time in both summer and winter", () => {
  for (const [date, close] of [
    ["2027-11-26", "18:00"],
    ["2028-07-03", "17:00"],
    ["2028-11-24", "18:00"],
    ["2029-07-03", "17:00"],
    ["2029-11-23", "18:00"],
    ["2029-12-24", "18:00"],
  ] as const) {
    const end = Date.parse(date + "T" + close + "Z");
    assert.equal(sessionMinute(end - 1), 209, date);
    assert.equal(sessionMinute(end), -1, date);
  }
});

test("the early price window expires at publication plus one hour, not discovery plus one hour", () => {
  const report = makeReport(
    "Apple raises guidance after iPhone demand update",
    "https://example.test/article",
    "Test Publisher",
    "2026-12-30T14:00:00.000Z",
    Date.parse("2026-12-30T14:58:00.000Z"),
  );
  assert.ok(report);
  const memory = emptyMemory();
  memory.reports = [report];

  const clocks = [
    ["2026-12-30T14:59:59.999Z", true, ["AAPL"]],
    ["2026-12-30T15:00:00.000Z", false, []],
    ["2026-12-30T15:00:00.001Z", false, []],
  ] as const;
  for (const [clock, expected, symbols] of clocks) {
    const now = Date.parse(clock);
    assert.equal(earlyCandidate(report, now), expected, clock);
    assert.deepEqual(priceTargets(memory, now).symbols, symbols, clock);
  }

  const feed = buildFeed(memory, Date.parse("2026-12-30T15:00:00.000Z"));
  assert.deepEqual(
    feed.reports.map((item) => item.id),
    [report.id],
  );
});

// A missing minute can hide a price move, so the screen accepts a gap of exactly three
// minutes between observations and reports anything longer.
test("a three-minute gap between price observations is measured, a four-minute gap is reported", () => {
  const published = Date.parse("2026-12-30T15:00:00.000Z");
  const now = Date.parse("2026-12-30T15:04:00.000Z");
  const report = makeReport(
    "Apple raises guidance after iPhone demand update",
    "https://example.test/article",
    "Test Publisher",
    "2026-12-30T15:00:00.000Z",
    Date.parse("2026-12-30T15:00:10.000Z"),
  );
  assert.ok(report);

  // One bar at the publication minute, then a second bar that ends three or four minutes later.
  const measure = (secondBarEnd: string) => {
    const memory = emptyMemory();
    memory.reports = [report];
    const bars = [
      { end: published, close: 100, high: 100, low: 100 },
      { end: Date.parse(secondBarEnd), close: 100.1, high: 100.1, low: 100 },
    ];
    const targets = priceTargets(memory, now);
    return applyPrices(memory, targets, new Map([["AAPL", bars]]), now, "iex");
  };

  const accepted = measure("2026-12-30T15:03:00.000Z");
  assert.equal(accepted.received, 1);
  assert.equal(accepted.screen.missing_quote, 0);
  assert.equal(accepted.screen.gaps, 0);
  assert.equal(accepted.comparable, 1);
  assert.equal(accepted.quiet.length, 1);

  const reported = measure("2026-12-30T15:04:00.000Z");
  assert.equal(reported.received, 1);
  assert.equal(reported.screen.missing_quote, 0);
  assert.equal(reported.screen.gaps, 1);
  assert.equal(reported.comparable, 0);
  assert.equal(reported.quiet.length, 0);
});
