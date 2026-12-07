import assert from "node:assert/strict";
import { test } from "node:test";
import type { Sql } from "@rarebird/db";
import type { AttentionAssessment, AttentionCandidate, EmergingEvent } from "@rarebird/contracts";
import { readFileSync } from "node:fs";
import { buildEmergingContext, sourceExcerpt, primarySource, type EmergingSourceRow } from "./emerging-context.js";
import { alignedPoints, freezeEmergingReference, initialEmergingOutcomes, outcomeProfile, settleEmergingOutcomes, type EmergingReference } from "./emerging-outcomes.js";
import { readEmergingEvaluation, writeEmergingJournal } from "./emerging-journal.js";
const now = Date.parse("2026-12-03T15:00:00Z"), at = (d = 0) => new Date(now + d).toISOString();
const row = (id: string, d: number): EmergingSourceRow => ({ beat_id: "b_bb964843350e", report_id: id, event_id: "ev_one", title: `NVIDIA new customer contract ${id}`,
  source: "Publisher", url: `https://publisher.example/${id}`, published_at: at(d), known_at: at(d + 1000), excerpt: "The company disclosed a firm contract covering additional deliveries next quarter, with a specified price and timetable." });
const candidate = (): AttentionCandidate => ({ beat_id: "b_bb964843350e", asset: "equity", ticker: "NVDA", label: "NVIDIA", market: null,
  news: [{ ...row("lead", -60000), published_at: at(-60000), known_at: at(-59000), event_id: "ev_one", identity: .99, relevance: .99, novelty: .9, materiality: .9, cluster_reports: 1 }], news_coverage: "bounded" });

test("real supplied snippets survive; empty RSS, copied headlines, link descriptions and Google redirects do not", () => {
  const r = row("a", -120000);
  assert.ok(sourceExcerpt(r));
  assert.equal(sourceExcerpt({ ...r, excerpt: "" }), null);
  assert.equal(sourceExcerpt({ ...r, excerpt: r.title }), null);
  assert.equal(sourceExcerpt({ ...r, excerpt: `<a href='${r.url}'>${r.title}</a>` }), null);
  assert.equal(sourceExcerpt({ ...r, excerpt: r.url }), null);
  assert.equal(sourceExcerpt({ ...r, url: "https://news.google.com/rss/articles/id" }), null);
});
test("primary classification requires the registered owner namespace, exact asset and HTTPS host", () => {
  const official = { ...row("a", -120000), provider_uri: "primary-feed:v1:nvidia-ir:guid", url: "https://investor.nvidia.com/news/story" };
  assert.equal(primarySource(official), true);
  for (const changed of [{ provider_uri: "random" }, { beat_id: "b_other" }, { url: "https://investor.nvidia.com.evil.example/story" },
    { url: "http://investor.nvidia.com/story" }, { url: "https://investor.nvidia.com:444/story" }, { url: "https://user@investor.nvidia.com/story" }, { provider_uri: "primary-feed:v1:nvidia-ir:" }])
    assert.equal(primarySource({ ...official, ...changed }), false);
});
test("context uses all same-event reports before presentation truncation and excludes future knowledge", () => {
  const c = candidate(), lead = row("lead", -60000), earlier = row("earlier", -180000);
  const laterKnown = { ...row("late", -180000), known_at: at(-59000) };
  const exactCutoff = { ...row("equal", -180000), known_at: lead.published_at };
  const otherEvent = { ...row("other", -240000), event_id: "ev_other" };
  const context = buildEmergingContext(c, [lead, earlier, laterKnown, exactCutoff, otherEvent, row("future", -30000)])!;
  assert.deepEqual(context.earlier_reports.map(r => r.report_id), ["earlier", "other"]);
  assert.equal(context.prior_coverage, "supplied");
  assert.deepEqual(context.expectations, []); assert.deepEqual(context.milestones, []);
  assert.equal(context.report.source_kind, "secondary", "publisher identity never establishes primary disclosure");
  assert.equal(buildEmergingContext(c, [lead])!.prior_coverage, "missing");
});
test("missing event identity permits real earlier exact-asset context but never invents missing excerpts", () => {
  const c = candidate(); delete c.news[0]!.event_id;
  const context = buildEmergingContext(c, [{ ...row("lead", -60000), event_id: null, excerpt: "" }, row("earlier", -180000)])!;
  assert.equal(context.report.excerpt, null); assert.equal(context.report.source_kind, "unknown");
  assert.equal(context.prior_coverage, "supplied"); assert.deepEqual(context.earlier_reports.map(r => r.report_id), ["earlier"]);
  assert.equal(buildEmergingContext(c, [{ ...row("lead", -60000), event_id: null, excerpt: "" }])!.prior_coverage, "missing");
});
test("first new event compares earlier other-event exact-asset reports and retains repeated facts across fragments", () => {
  const c = candidate(), lead = { ...row("lead", -60000), event_id: "ev_brand_new" };
  c.news[0]!.event_id = "ev_brand_new";
  const earlier = { ...row("earlier-event", -180000), event_id: "ev_older" };
  const copy = { ...row("copied-fragment", -240000), event_id: "ev_fragmented", title: lead.title, excerpt: lead.excerpt };
  const differentAsset = { ...row("wrong-asset", -120000), beat_id: "b_other" };
  const context = buildEmergingContext(c, [lead, earlier, copy, differentAsset])!;
  assert.equal(context.prior_coverage, "supplied");
  assert.deepEqual(context.earlier_reports.map(r => r.report_id), ["earlier-event", "copied-fragment"]);
  assert.equal(context.earlier_reports[1]!.excerpt, context.report.excerpt, "copied facts must reach novelty judgment despite fragmented event IDs");
});
test("context prioritizes four same-event priors then fills remaining capacity with recent asset baseline", () => {
  const same = Array.from({ length: 4 }, (_, i) => row(`same${i}`, -600000 - i * 60000));
  const other = Array.from({ length: 2 }, (_, i) => ({ ...row(`other${i}`, -180000 - i * 60000), event_id: "ev_other" }));
  const context = buildEmergingContext(candidate(), [row("lead", -60000), ...other, ...same])!;
  assert.deepEqual(context.earlier_reports.map(r => r.report_id), ["same0", "same1", "same2", "same3", "other0", "other1"]);
});
test("intentional six-report sampling stays supplied while actual upstream truncation remains unknown", () => {
  const rows = [row("lead", -60000), ...Array.from({ length: 9 }, (_, i) => row(String(i), -180000 - i * 60000))];
  const context = buildEmergingContext(candidate(), rows)!;
  assert.equal(context.earlier_reports.length, 6); assert.equal(context.prior_coverage, "supplied");
  assert.equal(buildEmergingContext(candidate(), rows, [], true)!.prior_coverage, "truncated");
});
test("outcomes with no frozen verified reference are explicitly missing, never reconstructed", async () => {
  const outcomes = initialEmergingOutcomes(now, null);
  assert.deepEqual(outcomes.map(o => o.status), ["missing", "missing", "missing"]);
  let calls = 0;
  assert.deepEqual(await settleEmergingOutcomes({ unsafe: () => { calls++; throw Error(); } } as unknown as Sql, null, outcomes, now + 300000), outcomes);
  assert.equal(calls, 0); assert.equal(outcomeProfile(candidate(), now), null);
});
test("aligned closes require every exact instrument at the same timestamp", () => {
  const profile = { instrument: "NVDA", benchmark: [{ instrument: "SPY", weight: 1 }] };
  const data = [{ instrument: "NVDA", close: 100, at: at(), known_at: at() }, { instrument: "SPY", close: 500, at: at(-60000), known_at: at() }];
  assert.equal(alignedPoints(data, profile, now - 120000, now), null);
  data.push({ instrument: "SPY", close: 500, at: at(), known_at: at() });
  assert.equal(alignedPoints(data, profile, now - 120000, now)?.length, 2);
});
function fakeSql() {
  const saved = new Map<string, { content_hash: string; record: any; revision: number; first: string; qualifying: boolean }>();
  const statements: string[] = [];
  return { saved, statements, sql: { async unsafe(q: string, p: any[] = []) {
    statements.push(q);
    if (q.startsWith("select content_hash")) return saved.has(p[0]) ? [saved.get(p[0])] : [];
    if (q.startsWith("insert into public.attention_event_journal")) {
      const old = saved.get(p[0]);
      saved.set(p[0], { content_hash: p[4], record: p[11], revision: old ? old.revision + (p[12] ? 1 : 0) : 1, first: old?.first ?? p[5], qualifying: old?.qualifying || p[6] });
    }
    return [];
  } } as unknown as Sql };
}
const event = (): EmergingEvent => ({ event_key: "event:ev_one", report_id: "lead", status: "insufficient_evidence", new_information: null,
  changed_expectations: null, materiality: null, evidence_support: null, mechanism: "unknown", checkpoint_id: null, checkpoint: null,
  qualifies: false, substantive_update: false, market_response: "unknown", response_scope: "no verified window", significance: "insufficient source support", source_kind: "unknown",
  latency: { publication_to_collection_ms: 1000, collection_to_assessment_ms: 59000, publication_to_assessment_ms: 60000 },
  context: buildEmergingContext(candidate(), [row("lead", -60000)])!, limitations: [] });
test("routine journal maintenance preserves explicit retained false-alert review labels", async () => {
  const storage = fakeSql(), c = candidate(), e = event();
  await writeEmergingJournal(storage.sql, [{ candidate: c, assessment: null, emerging: e }], now);
  [...storage.saved.values()][0]!.record.false_alert_review = "confirmed_false_alert";
  await writeEmergingJournal(storage.sql, [{ candidate: c, assessment: null, emerging: e }], now + 60_000);
  assert.equal([...storage.saved.values()][0]!.record.false_alert_review, "confirmed_false_alert");
});
test("journal includes rejected decisions, freezes first clocks/baseline, and does not revise on repeated assessments", async () => {
  const storage = fakeSql(), c = candidate(), e = event();
  await writeEmergingJournal(storage.sql, [{ candidate: c, assessment: null, emerging: e }], now);
  let saved = [...storage.saved.values()][0]!;
  assert.equal(storage.saved.size, 1); assert.equal(saved.record.emerging.qualifies, false);
  assert.equal(saved.record.baseline.attention_score, null); assert.equal(saved.record.outcomes[0].status, "missing");
  const first = saved.first, latency = saved.record.first_latency;
  const qualified = { ...e, qualifies: true, substantive_update: true };
  await writeEmergingJournal(storage.sql, [{ candidate: c, assessment: null, emerging: qualified }], now + 60000);
  saved = [...storage.saved.values()][0]!;
  assert.equal(storage.saved.size, 1); assert.equal(saved.revision, 1, "a changed judgment without changed content is not a new fact");
  assert.equal(saved.first, first); assert.deepEqual(saved.record.first_latency, latency);
  const update = { ...qualified, context: { ...e.context, report: { ...e.context.report, title: "NVIDIA adds another material contract detail" } } };
  await writeEmergingJournal(storage.sql, [{ candidate: c, assessment: null, emerging: update }], now + 120000);
  assert.equal([...storage.saved.values()][0]!.revision, 2);
  assert.ok(storage.statements.some(q => q.includes("interval '7 days'"))); assert.ok(storage.statements.some(q => q.includes("offset 10000")));
});
test("reject then qualify freezes distinct cohort clocks and later rejection cannot erase first qualification", async () => {
  const storage = fakeSql(), c = candidate(), e = event();
  const incumbent = { attention_score: 82, jev: { request_hash: "first-request", scores: { meaningful: .8, current_attention: .8 } } } as AttentionAssessment;
  await writeEmergingJournal(storage.sql, [{ candidate: c, assessment: incumbent, emerging: e, request_hash: "rejected-request" }], now);
  const initial = structuredClone([...storage.saved.values()][0]!.record);
  const qualified = { ...e, qualifies: true, substantive_update: true, status: "developing" as const,
    latency: { ...e.latency, collection_to_assessment_ms: 119000, publication_to_assessment_ms: 120000 } };
  await writeEmergingJournal(storage.sql, [{ candidate: c, assessment: incumbent, emerging: qualified, request_hash: "qualified-request" }], now + 60000);
  let saved = [...storage.saved.values()][0]!;
  assert.deepEqual(saved.record.first_decision, initial.first_decision);
  assert.equal(saved.record.first_decision.qualifies, false); assert.equal(saved.record.first_qualified.qualifies, true);
  assert.equal(saved.record.first_qualified.assessed_at, at(60000)); assert.equal(saved.record.first_qualified.request_hash, "qualified-request");
  assert.equal(saved.record.first_qualified.latency.publication_to_assessment_ms, 120000);
  assert.equal(saved.record.first_qualified.outcomes[0].due_at, at(16 * 60000));
  assert.equal(saved.record.outcomes[0].due_at, at(15 * 60000), "all-event outcome clock is not relabeled");
  assert.equal(saved.record.ranking_comparison.lead_time_ms, -60000, "incumbent entered the same-batch top three first");
  assert.equal(saved.record.false_alert_review, "unreviewed"); assert.equal(saved.qualifying, true);
  const firstQualified = structuredClone(saved.record.first_qualified);
  await writeEmergingJournal(storage.sql, [{ candidate: c, assessment: null, emerging: e, request_hash: "later-rejected-request" }], now + 120000);
  saved = [...storage.saved.values()][0]!;
  assert.equal(saved.record.emerging.qualifies, false); assert.equal(saved.qualifying, true);
  assert.deepEqual(saved.record.first_qualified, firstQualified); assert.deepEqual(saved.record.first_decision, initial.first_decision);
});
test("initial qualifier shares entry clock, later incumbent arrival is measured only in the declared batch scope", async () => {
  const storage = fakeSql(), c = candidate(), e = { ...event(), qualifies: true, substantive_update: true };
  await writeEmergingJournal(storage.sql, [{ candidate: c, assessment: null, emerging: e }], now);
  let saved = [...storage.saved.values()][0]!.record;
  assert.equal(saved.first_decision.assessed_at, saved.first_qualified.assessed_at);
  assert.deepEqual(saved.outcomes, saved.first_qualified.outcomes);
  assert.equal(saved.ranking_comparison.lead_time_ms, null); assert.equal(saved.ranking_comparison.censored, true);
  const incumbent = { attention_score: 82, jev: { request_hash: "request", scores: { meaningful: .8, current_attention: .8 } } } as AttentionAssessment;
  await writeEmergingJournal(storage.sql, [{ candidate: c, assessment: incumbent, emerging: { ...e, market_response: "reaction_underway" } }], now + 60000);
  saved = [...storage.saved.values()][0]!.record;
  assert.equal(saved.ranking_comparison.lead_time_ms, 60000); assert.equal(saved.ranking_comparison.scope, "same_evaluated_batch");
  assert.equal(saved.first_reaction_observed_at, at(60000)); assert.equal(saved.qualification_to_reaction_ms, 60000);
});
test("integrated qualifier rejected by incumbent floor keeps its raw score but no baseline rank or paired lead", async () => {
  const storage = fakeSql(), c = candidate(), e = { ...event(), qualifies: true, substantive_update: true };
  const assessment = { attention_score: 10, jev: { request_hash: "low-incumbent", scores: { meaningful: .1, current_attention: .1 } } } as AttentionAssessment;
  await writeEmergingJournal(storage.sql, [{ candidate: c, assessment, emerging: e }], now);
  const saved = [...storage.saved.values()][0]!.record;
  assert.equal(saved.baseline.attention_score, 10); assert.equal(saved.baseline.rank, null);
  assert.equal(saved.first_decision.baseline.rank, null); assert.equal(saved.first_qualified.baseline.rank, null);
  assert.equal(saved.ranking_comparison.incumbent_first_top_at, null);
  assert.equal(saved.ranking_comparison.emerging_first_top_at, at());
  assert.equal(saved.ranking_comparison.lead_time_ms, null); assert.equal(saved.ranking_comparison.censored, true);
});
test("source excerpt join tolerates JS Date millisecond precision only with matching literal identity", () => {
  const source = readFileSync(new URL("../../src/lib/attention-assessment-sources.ts", import.meta.url), "utf8");
  assert.match(source, /date_trunc\('milliseconds',original\.first_indexed_at\)=date_trunc\('milliseconds',r\.first_seen_at\)/);
  assert.match(source, /original\.title=r\.title and original\.url=r\.url and original\.source=r\.source and original\.provider_uri=r\.provider_uri/);
  assert.doesNotMatch(source, /original\.first_indexed_at=r\.first_seen_at/);
});
test("journal compacts oversized context explicitly without losing rejected rows or inventing excerpts", async () => {
  const storage = fakeSql(), e = event();
  e.context.earlier_reports = Array.from({ length: 6 }, (_, i) => ({ ...e.context.report, report_id: `prior${i}`, excerpt: "x".repeat(2400), title: "t".repeat(500) }));
  await writeEmergingJournal(storage.sql, [{ candidate: candidate(), assessment: null, emerging: e, request_hash: "exact-paid-input" }], now);
  const saved = [...storage.saved.values()][0]!.record;
  assert.equal(saved.context_omitted, "size_limit"); assert.equal(saved.emerging, null);
  assert.equal(saved.emerging_summary.qualifies, false); assert.equal(saved.request_hash, "exact-paid-input");
  assert.match(saved.context_json_sha256, /^[a-f0-9]{64}$/); assert.ok(Buffer.byteLength(JSON.stringify(saved)) < 16384);
});
test("stock outcomes freeze aligned real closes and settle once without rolling-return inference", async () => {
  const c = candidate();
  c.market = { id: "stock-test", observed_at: at(), known_at: at(), window_start: at(-300000), window_end: at(), expires_at: at(300000),
    source: "Alpaca iex", source_url: "https://alpaca.markets/data", scope: "actual shares", direction: "up", return_percent: 1, relative_return_percent: .5,
    residual_z: 3, relative_volume: 2, volatility_ratio: null, spread_bps: 1, unusual: true, detector: "stock-test", baseline_status: "ready", reasons: [] };
  let closeAt = now, asset = 100, benchmark = 500, calls = 0;
  const sql = { async unsafe() { calls++; return [
    { symbol: "NVDA", started_at: new Date(closeAt - 60000), observed_at: new Date(closeAt), bar: { close: asset, volume: 10 } },
    { symbol: "SPY", started_at: new Date(closeAt - 60000), observed_at: new Date(closeAt), bar: { close: benchmark, volume: 10 } },
  ]; } } as unknown as Sql;
  const reference = await freezeEmergingReference(sql, c, now); assert.ok(reference); assert.equal(reference.market_at, at());
  closeAt += 15 * 60000; asset = 110; benchmark = 505;
  const outcomes = await settleEmergingOutcomes(sql, reference, initialEmergingOutcomes(now, reference), closeAt);
  assert.equal(outcomes[0]!.status, "observed"); assert.ok(Math.abs(outcomes[0]!.excess_return! - .09) < 1e-9);
  assert.equal(outcomes[0]!.market_at, at(15 * 60000)); assert.equal(outcomes[1]!.status, "pending");
  const before = calls; assert.deepEqual(await settleEmergingOutcomes(sql, reference, outcomes, closeAt), outcomes); assert.equal(calls, before);
});
test("late-backfilled stock prices cannot repair an outcome after its ten-minute retention grace", async () => {
  const reference: EmergingReference = { kind: "stock", feed: "iex", instrument: "NVDA", benchmark: [{ instrument: "SPY", weight: 1 }],
    interval_ms: 60000, assessed_at: at(), market_at: at(), scope: "test", points: [
      { instrument: "NVDA", at: at(), known_at: at(), close: 100 }, { instrument: "SPY", at: at(), known_at: at(), close: 500 }] };
  const queries: any[][] = [];
  const sql = { async unsafe(_q: string, p: any[]) { queries.push(p); return [
    { symbol: "NVDA", started_at: at(14 * 60000), observed_at: at(60 * 60000), bar: { close: 110, volume: 10 } },
    { symbol: "SPY", started_at: at(14 * 60000), observed_at: at(60 * 60000), bar: { close: 505, volume: 10 } },
  ]; } } as unknown as Sql;
  const outcomes = await settleEmergingOutcomes(sql, reference, initialEmergingOutcomes(now, reference).slice(0, 1), now + 120 * 60000);
  assert.equal(outcomes[0]!.status, "missing"); assert.equal(outcomes[0]!.asset_return, null);
  assert.equal(queries[0]![4], (now + 25 * 60000) / 1000, "price known-time SQL is capped at due plus grace");
});
test("current crypto instrument verification does not suppress timely historical prices or admit late prices", async () => {
  const ids = ["kraken:XBTUSD", "kraken:ETHUSD", "kraken:SOLUSD"];
  const reference: EmergingReference = { kind: "crypto", feed: "kraken", instrument: ids[0]!, benchmark: [{ instrument: ids[1]!, weight: .5 }, { instrument: ids[2]!, weight: .5 }],
    interval_ms: 300000, assessed_at: at(), market_at: at(), scope: "test", points: ids.map(instrument => ({ instrument, at: at(), known_at: at(), close: 100 })) };
  let observed = at(20 * 60000), priceKnownBy: number | undefined;
  const tick = now + 120 * 60000;
  const sql = { async unsafe(q: string, p: any[]) {
    if (q.includes("newsbeat_market_sources")) return ids.map(instrument_id => ({ instrument_id,
      snapshot: { instrument: { id: instrument_id, kind: "crypto", status: "online", verified_at: new Date(tick).toISOString() } } }));
    priceKnownBy = p[3];
    return ids.map((instrument_id, i) => ({ instrument_id, started_at: at(10 * 60000), observed_at: observed, close_price: i === 0 ? 110 : 100, trades: 10 }));
  } } as unknown as Sql;
  const initial = initialEmergingOutcomes(now, reference).slice(0, 1);
  const timely = await settleEmergingOutcomes(sql, reference, initial, tick);
  assert.equal(timely[0]!.status, "observed"); assert.ok(Math.abs(timely[0]!.asset_return! - .1) < 1e-9);
  assert.equal(priceKnownBy, (now + 25 * 60000) / 1000);
  observed = at(30 * 60000);
  assert.equal((await settleEmergingOutcomes(sql, reference, initial, tick))[0]!.status, "missing");
});
test("journal refuses oversized batches and evaluation reads are SELECT-only", async () => {
  const storage = fakeSql();
  await assert.rejects(writeEmergingJournal(storage.sql, Array.from({ length: 9 }, () => ({ candidate: candidate(), assessment: null })), now), /batch_too_large/);
  await readEmergingEvaluation(storage.sql, now);
  assert.ok(storage.statements.every(q => q.startsWith("select")));
});
