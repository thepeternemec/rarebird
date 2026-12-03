import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import type { Sql } from "@rarebird/db";
import { readAttentionAssessments } from "./attention-assessment-store.js";

const now = Date.parse("2026-12-03T21:00:00Z");
const asOf = new Date(now - 240000).toISOString();
const snapshot = () => ({
  scope: "all_assets" as const, as_of: asOf,
  tracking_started_at: "2026-12-03T12:00:00.000Z", retention_days: 30 as const,
  entries: 17, qualifying: 4, nonqualifying: 13,
  outcomes: { observed: 9, pending: 12, missing: 30 },
  qualified_outcomes: { observed: 3, pending: 6, missing: 3 },
  baseline_comparison: "prospective_same_candidate_set" as const,
  ranking_comparison: { top_n: 3 as const, scope: "same_evaluated_batch" as const, paired_entries: 2, censored_entries: 15, mean_lead_time_ms: -60000 },
  false_alert_reviews: { reviewed: 0, false_alerts: 0, unreviewed: 17 },
});
function fakeStorage(evaluation: unknown, encoded = false) {
  const queries: Array<{ sql: string; params: unknown[] }> = [];
  const coverage = { candidate_assets: 19, evaluated_assets: 8, market_assets: 12, news_assets: 7, excluded_assets: 0,
    truncated: false, worker_status: "ready", worker_last_success_at: new Date(now - 30000).toISOString(), notes: ["Bounded saved worker coverage."],
    emerging_evaluation: evaluation };
  const sql = { async unsafe(query: string, params: unknown[] = []) {
    queries.push({ sql: query, params });
    if (query.startsWith("select status,last_success_at,coverage from public.attention_assessment_state")) {
      return [{ status: "ready", last_success_at: new Date(now - 30000), coverage: encoded ? JSON.stringify(coverage) : coverage }];
    }
    if (query.startsWith("select record from public.attention_assessments")) return [];
    throw new Error("Public read attempted an unexpected query");
  } } as unknown as Sql;
  return { sql, queries, coverage };
}
function assertTwoReadQueries(queries: Array<{ sql: string }>) {
  assert.equal(queries.length, 2, "public attention reads only load worker state and current assessment rows");
  assert.ok(queries.every(q => /^select\b/i.test(q.sql)));
  assert.ok(queries.every(q => !/attention_event_(?:journal|tracking)|jsonb_array_elements|\bcount\s*\(|\bavg\s*\(/i.test(q.sql)), "journal aggregation belongs to the worker, not GET/MCP");
}

test("public evaluation reuses saved global worker rollup with exactly two SELECTs and unchanged snapshot time", async () => {
  const saved = snapshot(), storage = fakeStorage(saved);
  const response = await readAttentionAssessments({}, { sql: storage.sql, now });
  assertTwoReadQueries(storage.queries);
  assert.deepEqual(response.evaluation, saved);
  assert.equal(response.evaluation!.as_of, asOf, "a public read cannot refresh old evaluation observations");
  assert.equal(response.generated_at, new Date(now).toISOString());
  assert.equal(Object.hasOwn(response.coverage, "emerging_evaluation"), false, "the large rollup is not duplicated inside coverage");
  assert.equal(storage.coverage.emerging_evaluation, saved, "read projection never mutates saved state");
});

test("asset and exact-beat filters preserve explicit all-assets evaluation scope instead of fabricating filtered counts", async () => {
  for (const query of [{ asset: "equity" }, { asset: "crypto", beat_id: "b_06c91290de1c" }, { beat_id: "b_bb964843350e" }]) {
    const saved = snapshot(), storage = fakeStorage(saved, true);
    const response = await readAttentionAssessments(query, { sql: storage.sql, now });
    assertTwoReadQueries(storage.queries);
    assert.deepEqual(response.evaluation, saved);
    assert.equal(response.evaluation!.scope, "all_assets");
    assert.equal(response.evaluation!.as_of, asOf); assert.equal(response.evaluation!.entries, 17);
    assert.equal(Object.hasOwn(response.coverage, "emerging_evaluation"), false);
    assert.deepEqual(storage.queries[1]!.params, [now / 1000, query.asset ?? null, query.beat_id ?? null], "only assessment rows receive caller filters");
  }
});

test("malformed or missing saved evaluation is omitted, never replaced with an invented zero cohort", async () => {
  for (const malformed of [undefined, null, {}, { ...snapshot(), entries: -1 }, { ...snapshot(), as_of: "not-a-date" }, { ...snapshot(), scope: "crypto" }]) {
    const storage = fakeStorage(malformed);
    const response = await readAttentionAssessments({ asset: "crypto" }, { sql: storage.sql, now });
    assertTwoReadQueries(storage.queries);
    assert.equal(response.evaluation, undefined);
    assert.equal(Object.hasOwn(response, "evaluation"), false);
    assert.equal(Object.hasOwn(response.coverage, "emerging_evaluation"), false);
  }
});

test("daily operator caps remain while the attention lane does not inherit the event worker minute watermark", () => {
  const source = readFileSync(new URL("../../src/lib/attention-assessment-store.ts", import.meta.url), "utf8");
  const reservation = source.match(/`update public\.event_flow_budget set[\s\S]*?returning day`/)?.[0];
  assert.ok(reservation, "find the exact daily budget reservation SQL");
  assert.match(reservation, /\$3::integer is null or questions_reserved\+\$1<=\$3/);
  assert.match(reservation, /\$4::numeric is null or usd_reserved\+\$2<=\$4/);
  assert.doesNotMatch(reservation, /last_reserved_at|interval '60 seconds'/, "a separately scheduled attention run must not starve behind event scoring");
  assert.match(source, /Object\.keys\(input\.questions\)\.length, config\.requestUsd \?\? 0, config\.dailyQuestions, config\.dailyUsd/);
});
