import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { isPollDue } from "./index.js";

const now = Date.parse("2026-12-03T12:00:00.000Z");
const minutesAgo = (value: number) => now - value * 60_000;
const beat = { refresh_interval_minutes: 10, freshness_slo_minutes: 30 };

test("a topic never checked is always due", () => {
  assert.equal(isPollDue(beat, undefined, now), true);
  assert.equal(isPollDue(beat, { last: 0, count: 0 }, now), true);
});

test("a topic that produced articles keeps its configured interval", () => {
  assert.equal(isPollDue(beat, { last: minutesAgo(9), count: 3 }, now), false);
  assert.equal(isPollDue(beat, { last: minutesAgo(10), count: 3 }, now), true);
  assert.equal(isPollDue(beat, { last: minutesAgo(30), count: 1 }, now), true);
});

test("a topic that produced nothing backs off, but never past its freshness SLO", () => {
  // 10-minute interval, 30-minute SLO: a quiet topic waits 20 minutes, not 30,
  // so it is checked again before its status could read as stale.
  assert.equal(isPollDue(beat, { last: minutesAgo(10), count: 0 }, now), false);
  assert.equal(isPollDue(beat, { last: minutesAgo(19), count: 0 }, now), false);
  assert.equal(isPollDue(beat, { last: minutesAgo(20), count: 0 }, now), true);
  assert.equal(isPollDue(beat, { last: minutesAgo(29), count: 0 }, now), true);
});

test("backoff never exceeds the SLO margin even with a long configured interval", () => {
  // 10-minute base, 30-minute SLO stays capped at 20 minutes rather than 30.
  assert.equal(isPollDue(beat, { last: minutesAgo(25), count: 0 }, now), true);
  // A loose SLO allows the full three-interval backoff.
  assert.equal(isPollDue({ refresh_interval_minutes: 10, freshness_slo_minutes: 90 }, { last: minutesAgo(25), count: 0 }, now), false);
  assert.equal(isPollDue({ refresh_interval_minutes: 10, freshness_slo_minutes: 90 }, { last: minutesAgo(30), count: 0 }, now), true);
});

test("the configured interval is honoured instead of a hard-coded one", () => {
  assert.equal(isPollDue({ refresh_interval_minutes: 60, freshness_slo_minutes: 120 }, { last: minutesAgo(20), count: 2 }, now), false);
  assert.equal(isPollDue({ refresh_interval_minutes: 60, freshness_slo_minutes: 120 }, { last: minutesAgo(59), count: 2 }, now), false);
  assert.equal(isPollDue({ refresh_interval_minutes: 60, freshness_slo_minutes: 120 }, { last: minutesAgo(60), count: 2 }, now), true);
});

test("a short grace absorbs cron jitter without skipping a whole cycle", () => {
  // 10 minutes minus 15 seconds of slack: due.
  assert.equal(isPollDue(beat, { last: now - (10 * 60_000 - 15_000), count: 1 }, now), true);
  assert.equal(isPollDue(beat, { last: now - (10 * 60_000 - 20_000), count: 1 }, now), false);
});

test("the article writer is defined once and locks per topic", () => {
  const ingest = readFileSync(new URL("../../../db/news-ingest.sql", import.meta.url), "utf8");
  const schema = readFileSync(new URL("../../../db/schema.sql", import.meta.url), "utf8");
  const local = readFileSync(new URL("../../../db/migrate.mjs", import.meta.url), "utf8");
  const production = readFileSync(new URL("../../../db/migrate-events-production.mjs", import.meta.url), "utf8");
  assert.match(ingest, /create or replace function public\.append_news_articles/);
  assert.match(ingest, /pg_advisory_xact_lock\(hashtext\('news_articles:' \|\| p_beat_id\)\)/);
  assert.doesNotMatch(ingest, /pg_advisory_xact_lock\(762341987\)/, "the global writer queue is gone");
  assert.doesNotMatch(schema, /create or replace function public\.append_news_articles/, "one definition only");
  for (const migration of [local, production]) assert.match(migration, /news-ingest\.sql/);
});
