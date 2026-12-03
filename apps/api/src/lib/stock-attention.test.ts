import assert from "node:assert/strict";
import { test } from "node:test";
import { SEED_BEATS, StockAttentionResponseSchema } from "@rarebird/contracts";
import { aggregateStockAttention, attentionScore, ATTENTION_WINDOW_MS, type AttentionMapping, type AttentionContext } from "./stock-attention.js";
import { readStockAttention } from "./stock-attention-store.js";
import { eventQuestionCount, eventScoringBatch, type EventJob } from "./event-flow.js";

const now = Date.parse("2026-12-02T22:00:00.000Z");
const apple = SEED_BEATS.find(a => a.ticker === "AAPL")!;
const nvidia = SEED_BEATS.find(a => a.ticker === "NVDA")!;
const btc = SEED_BEATS.find(a => a.ticker === "BTC" && a.asset === "crypto")!;
const context: AttentionContext = { pending_comparisons: 0, failed_comparisons: 0, feed_rows: 20, feed_rows_ahead_of_cursor: 0, worker_status: "idle", worker_last_success_at: new Date(now).toISOString(), truncated: false };
const report = (id: string, changes: Partial<AttentionMapping> = {}): AttentionMapping => ({
  report_id: id, beat_id: apple.beat_id, title: `A distinct development ${id}`, url: `https://example.com/${id}`, source: `Wire ${id}`,
  published_at: new Date(now).toISOString(), status: "scored", p1: .95, p2: .90, novelty_probability: .85, materiality_probability: .80,
  model: "test-model", request_hash: `hash-${id}`, scored_at: new Date(now).toISOString(), ...changes,
});
const aggregate = (rows: AttentionMapping[], ctx: Partial<AttentionContext> = {}, type: "equity" | "crypto" = "equity") =>
  aggregateStockAttention(rows, [], { ...context, ...ctx }, now, 10, type);
const near = (a: number, b: number) => assert.ok(Math.abs(a - b) < 1e-10, `${a} != ${b}`);

test("attention composes four factors on one mapping and publishes provenance and strict contract", () => {
  const result = aggregate([report("a")]);
  assert.equal(result.status, "ready");
  assert.ok(StockAttentionResponseSchema.safeParse(result).success);
  near(result.ranking[0]!.score, 58.14);
  const e = result.ranking[0]!.evidence[0]!;
  near(e.product, .95 * .9 * .85 * .8);
  assert.equal(e.model, "test-model");
  assert.equal(e.request_hash, "hash-a");
  near(attentionScore([1, 1, 1]), 100);
  near(attentionScore([]), 0);
  near(attentionScore([.5, .4, .3, 1].slice(0, 3)), 100 * (.5 + .5 * (.1 + .9 * .0375)));
});

test("publication window includes exact endpoints, excludes missing/future/invalid/old; recency half-life is 2h", () => {
  const result = aggregate([
    report("start", { published_at: new Date(now - ATTENTION_WINDOW_MS).toISOString() }),
    report("half", { published_at: new Date(now - ATTENTION_WINDOW_MS / 2).toISOString() }), report("end"),
    report("old", { published_at: new Date(now - ATTENTION_WINDOW_MS - 1).toISOString() }),
    report("future", { published_at: new Date(now + 1).toISOString() }), report("missing", { published_at: null }),
    report("invalid", { published_at: "invalid" }),
  ]);
  assert.equal(result.coverage.mapping_candidates, 3);
  assert.deepEqual(result.ranking[0]!.evidence.map(e => e.report_id), ["end", "half", "start"]);
  assert.deepEqual(result.ranking[0]!.evidence.map(e => e.recency_weight), [1, .5, .25]);
  assert.equal(aggregateStockAttention([report("a")], [], context, now + ATTENTION_WINDOW_MS + 1).ranking.length, 0);
});

test("legacy/null/nonfinite/missing provenance/non-scored judgments never become synthetic zeros", () => {
  const result = aggregate([
    report("null", { novelty_probability: null }), report("nan", { materiality_probability: NaN }),
    report("infinite", { p1: Infinity }), report("outside", { p2: 1.1 }), report("negative", { novelty_probability: -.01 }),
    report("model", { model: null }), report("hash", { request_hash: null }), report("time", { scored_at: null }),
    report("future-time", { scored_at: new Date(now + 1).toISOString() }),
    report("pending", { status: "pending" }), report("running", { status: "running" }), report("failed", { status: "failed" }),
  ]);
  assert.equal(result.status, "partial");
  assert.deepEqual(result.ranking, []);
  assert.equal(result.coverage.incomplete_mappings, 9);
  assert.equal(result.coverage.pending_mappings, 2);
  assert.equal(result.coverage.failed_mappings, 1);
  assert.equal(result.coverage.complete_mappings, 0);
});

test("identity/relevance gates use exact boundaries and asset classes never leak into each other", () => {
  const rows = [report("pass", { p1: .85, p2: .7 }), report("identity", { p1: .8499 }),
    report("relevance", { p2: .6999 }), report("crypto", { beat_id: btc.beat_id }), report("unknown", { beat_id: "unknown" })];
  const result = aggregate(rows);
  assert.equal(result.coverage.mapping_candidates, 3);
  assert.equal(result.coverage.excluded_mappings, 2);
  assert.equal(result.coverage.eligible_mappings, 1);
  assert.equal(result.ranking[0]!.evidence[0]!.report_id, "pass");
  // The same judgments rank independently under the crypto class; equities stay out.
  const crypto = aggregate(rows, {}, "crypto");
  assert.equal(crypto.asset, "crypto");
  // Crypto uses a disclosed lower identity floor; equities keep the app-wide policy.
  assert.deepEqual(crypto.gates, { identity: 0.75, relevance: 0.70 });
  assert.deepEqual(aggregate(rows).gates, { identity: 0.85, relevance: 0.70 });
  assert.equal(aggregate([report("near", { beat_id: btc.beat_id, p1: .8, p2: .9 })], {}, "crypto").coverage.eligible_mappings, 1);
  assert.equal(aggregate([report("near", { p1: .8, p2: .9 })]).coverage.eligible_mappings, 0);
  assert.deepEqual(crypto.ranking.map(r => r.beat_id), [btc.beat_id]);
  assert.equal(crypto.coverage.catalog_assets, SEED_BEATS.filter(a => a.asset === "crypto").length);
  assert.ok(StockAttentionResponseSchema.safeParse(crypto).success);
  assert.equal(aggregate(rows).coverage.catalog_assets, SEED_BEATS.filter(a => (a.asset ?? "equity") === "equity").length);
});

test("zero is a valid complete mapping but no positive evidence yields no ranked recommendation", () => {
  const result = aggregate([report("zero", { novelty_probability: 0 })]);
  assert.equal(result.status, "empty");
  assert.equal(result.coverage.complete_mappings, 1);
  assert.equal(result.coverage.eligible_mappings, 1);
  assert.equal(result.ranking.length, 0);
});

test("exact cross-source title/URL copies collapse; volume cannot add unlimited stock strength", () => {
  const a = report("a");
  const copies = Array.from({ length: 100 }, (_, i) => report(`copy${i}`, { title: a.title }));
  const result = aggregate([a, ...copies]);
  near(result.ranking[0]!.score, aggregate([a]).ranking[0]!.score);
  assert.equal(result.ranking[0]!.suppressed_reports, 100);
  assert.equal(result.ranking[0]!.evidence[0]!.cluster_reports, 101);
  const url = aggregate([a, report("url-copy", { url: a.url })]);
  assert.equal(url.ranking[0]!.evidence_clusters, 1);
  near(attentionScore([.1, .1, .1, ...Array(100).fill(.1)]), attentionScore([.1, .1, .1]));
  assert.ok(attentionScore([.1, .1, .1]) < attentionScore([.8]));
});

test("exact-title normalization preserves economically meaningful signs and questions", () => {
  const result = aggregate([report("up", { title: "Apple raises outlook +10%" }), report("down", { title: "Apple raises outlook -10%" }),
    report("question", { title: "Apple raises outlook +10%?" })]);
  assert.equal(result.ranking[0]!.evidence_clusters, 3);
});

test("stored pair judgments suppress repeats with complete-link, never a transitive bridge", () => {
  const rows = [report("a"), report("b"), report("c")];
  const pairs = [{ left_report_id: "a", right_report_id: "b", p1: .90, p2: .1 },
    { left_report_id: "b", right_report_id: "c", p1: .95, p2: .95 }];
  const result = aggregateStockAttention(rows, pairs, context, now);
  assert.equal(result.ranking[0]!.evidence_clusters, 2);
  assert.equal(result.ranking[0]!.suppressed_reports, 1);
  assert.deepEqual(result, aggregateStockAttention([...rows].reverse(), [...pairs].reverse(), context, now));
  const duplicate = aggregateStockAttention(rows.slice(0, 2), [{ ...pairs[0]!, p1: .1, p2: .9 }], context, now);
  assert.equal(duplicate.ranking[0]!.evidence_clusters, 1);
});

test("grouping remains bounded for a concentrated 20k-report stream and discloses CPU truncation", () => {
  const distinct = Array.from({ length: 20_000 }, (_, i) => report(`distinct-${i}`));
  const result = aggregate(distinct);
  assert.equal(result.coverage.grouping_truncated, false);
  assert.equal(result.ranking[0]!.evidence_clusters, 20_000);
  assert.equal(result.ranking[0]!.contributing_clusters, 3);
  const copies = Array.from({ length: 1000 }, (_, i) => report(`copy-${i}`, { title: "Same copied title" }));
  const bounded = aggregate(copies);
  assert.equal(bounded.status, "partial");
  assert.equal(bounded.coverage.grouping_truncated, true);
  assert.equal(bounded.ranking[0]!.evidence_clusters, 1);
  assert.ok(bounded.ranking[0]!.suppressed_reports < 999, "unprocessed reports are not claimed as deduplicated");
  near(bounded.ranking[0]!.score, aggregate([copies[0]!]).ranking[0]!.score);
});

test("stock factors are never component-wise maxima and raw score sorting precedes display rounding", () => {
  const a = report("high-novelty", { novelty_probability: 1, materiality_probability: .1 });
  const b = report("high-materiality", { novelty_probability: .1, materiality_probability: 1, title: a.title });
  const result = aggregate([a, b, report("nvda", { beat_id: nvidia.beat_id, novelty_probability: .100001, materiality_probability: 1 })]);
  assert.equal(result.ranking[0]!.beat_id, nvidia.beat_id);
  near(result.ranking[1]!.score, 8.55);
  assert.equal(result.ranking[1]!.evidence.length, 1);
});

test("partial and empty are honest about ingestion/scoring gaps, truncation and stale/disabled workers", () => {
  assert.equal(aggregate([]).status, "empty");
  for (const change of [{ pending_comparisons: 1 }, { failed_comparisons: 1 }, { feed_rows_ahead_of_cursor: 1 }, { truncated: true }, { worker_status: "failed" },
    { worker_status: "disabled" }, { worker_last_success_at: null }, { worker_last_success_at: new Date(now - 300001).toISOString() }]) {
    assert.equal(aggregate([report("a")], change).status, "partial");
  }
  const result = aggregateStockAttention([report("a"), report("b", { beat_id: nvidia.beat_id })], [], context, now, 1);
  assert.equal(result.coverage.ranked_stocks, 2);
  assert.equal(result.coverage.returned_stocks, 1);
});

test("read failure is unavailable, rejects invalid query before storage; no paid transports", async () => {
  const sql = { begin: async () => { throw new Error("offline"); } } as unknown as NonNullable<Parameters<typeof readStockAttention>[1]>;
  const result = await readStockAttention({}, sql, now);
  assert.equal(result.status, "unavailable");
  assert.equal(result.ranking.length, 0);
  assert.ok(StockAttentionResponseSchema.safeParse(result).success);
  await assert.rejects(() => readStockAttention({ hours: 24 }, sql, now), /window_hours/);
  await assert.rejects(() => readStockAttention({ limit: 51 }, sql, now), /1–50/);
  await assert.rejects(() => readStockAttention({ asset: "commodity" }, sql, now), /asset/);
});

test("storage read scans the full publication window independently of event pagination in one read-only snapshot", async () => {
  const statements: string[] = [];
  const values: unknown[][] = [];
  const tx = Object.assign(async (strings: TemplateStringsArray, ...parameters: unknown[]) => {
    const statement = strings.join("?"); statements.push(statement); values.push(parameters);
    if (statement.includes("from event_flow_state")) return [{ status: "idle", last_success_at: new Date(now), source_cursor: "42" }];
    if (statement.includes("from news_articles")) return [{ rows: 4, unimported: 1 }];
    if (statement.includes("from event_flow_reports r")) return [report("unmaterialized"), report("new-member-of-old-event")];
    if (statement.includes("kind='pair'")) return [
      { left_report_id: "unmaterialized", right_report_id: "new-member-of-old-event", p1: .99, p2: .99, status: "scored" },
      { left_report_id: "unmaterialized", right_report_id: "new-member-of-old-event", p1: null, p2: null, status: "pending" },
    ];
    if (statement.includes("set local")) return [];
    throw new Error(`Unexpected SQL: ${statement}`);
  }, { array: (input: unknown) => input });
  const sql = { begin: async (mode: string, callback: (value: typeof tx) => unknown) => {
    assert.equal(mode, "isolation level repeatable read read only"); return callback(tx);
  } } as unknown as NonNullable<Parameters<typeof readStockAttention>[1]>;
  const result = await readStockAttention({ limit: 1 }, sql, now);
  assert.equal(result.status, "partial");
  assert.equal(result.coverage.mapping_candidates, 2);
  assert.equal(result.coverage.feed_rows_ahead_of_cursor, 1);
  assert.equal(result.coverage.pending_comparisons, 1);
  assert.equal(result.ranking[0]!.eligible_reports, 2);
  assert.equal(result.ranking[0]!.evidence_clusters, 1);
  assert.equal(statements.length, 5);
  assert.ok(statements.every(s => !/event_flow_events|event_flow_members|insert |update |delete /i.test(s)));
  const readIndex = statements.findIndex(s => s.includes("from event_flow_reports r"));
  assert.ok(values[readIndex]!.includes(new Date(now - ATTENTION_WINDOW_MS).toISOString()));
  assert.ok(values[readIndex]!.includes(new Date(now).toISOString()));
  assert.ok(StockAttentionResponseSchema.safeParse(result).success);
});

test("fresh-headline lane preserves old-queue progress, removes overlaps and keeps the same request bound", () => {
  const job = (id: string): EventJob => ({ job_id: id, kind: "mapping", left_report_id: id, right_report_id: null, beat_id: apple.beat_id });
  const fresh = Array.from({ length: 30 }, (_, i) => job(`fresh-${i}`));
  const old = Array.from({ length: 24 }, (_, i) => job(`old-${i}`));
  const batch = eventScoringBatch(fresh, old);
  assert.equal(batch.length, 24);
  assert.deepEqual(batch.slice(0, 12), fresh.slice(0, 12));
  assert.deepEqual(batch.slice(12), old.slice(0, 12));
  assert.equal(new Set(eventScoringBatch(fresh, [...fresh.slice(0, 12), ...old]).map(j => j.job_id)).size, 24);
  assert.deepEqual(eventScoringBatch([], old), old);
  assert.equal(eventQuestionCount(batch), 144);
});

test("paid question accounting counts six per mapping and two per pair", () => {
  const mapping: EventJob = { job_id: "x", kind: "mapping", left_report_id: "a", right_report_id: null, beat_id: apple.beat_id };
  assert.equal(eventQuestionCount([mapping, { ...mapping, kind: "pair", right_report_id: "b", beat_id: null }]), 8);
  assert.equal(eventQuestionCount(Array(24).fill(mapping)), 144);
});
