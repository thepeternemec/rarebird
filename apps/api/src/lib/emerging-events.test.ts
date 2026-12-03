import assert from "node:assert/strict";
import { test } from "node:test";
import { EmergingEventSchema, type AttentionCandidate, type EmergingContext, type EmergingEvidence, type AttentionMarketObservation } from "@rarebird/contracts";
import { addEmergingQuestions, composeEmergingEvent, emergingPriority, prepareEmergingContext } from "./emerging-events.js";
import type { TypeSafeTypedInput, TypeSafeTypedResult, TypeSafeAnswer } from "./typesafe.js";
import { buildAttentionInput, composeAttentionAssessment, rankAttentionAssessments } from "./attention-assessment.js";
import { trackAttentionDiscovery } from "./attention-discovery.js";

const now = Date.parse("2026-12-03T16:00:00.000Z");
const evidence = (overrides: Partial<EmergingEvidence> = {}): EmergingEvidence => ({
  report_id: "r_new", event_id: "upstream_1", title: "Issuer signs a new multiyear supply contract", source: "Issuer newsroom",
  url: "https://example.com/new", published_at: "2026-12-03T15:00:00.000Z", known_at: "2026-12-03T15:00:30.000Z",
  excerpt: "The issuer announced a signed multiyear supply agreement with a disclosed minimum annual order of 500 units, beginning next quarter.", source_kind: "primary", ...overrides,
});
const context = (overrides: Partial<EmergingContext> = {}): EmergingContext => ({ report: evidence(), prior_coverage: "supplied",
  earlier_reports: [evidence({ report_id: "r_prior", title: "Issuer is discussing a possible supply agreement", url: "https://example.com/prior",
    published_at: "2026-12-03T13:00:00.000Z", known_at: "2026-12-03T13:02:00.000Z", excerpt: "The issuer said discussions were continuing and that no agreement had been signed or minimum annual order agreed with the counterparty." })],
  expectations: [{ id: "baseline", text: "The issuer previously said no agreement had been signed.", source_url: "https://example.com/baseline", known_at: "2026-12-03T13:03:00.000Z" }],
  milestones: [{ id: "delivery", text: "Check the supplied scheduled first delivery announcement.", source_url: "https://example.com/schedule", known_at: "2026-12-03T13:03:00.000Z", scheduled_at: "2026-12-10T12:00:00.000Z" }], ...overrides,
});
const market = (overrides: Partial<AttentionMarketObservation> = {}): AttentionMarketObservation => ({
  id: "m_1", observed_at: "2026-12-03T15:59:00.000Z", known_at: "2026-12-03T15:59:30.000Z", expires_at: "2026-12-03T16:10:00.000Z",
  window_start: "2026-12-03T15:00:30.000Z", window_end: "2026-12-03T15:59:00.000Z", source: "Measured venue", source_url: "https://example.com/market",
  scope: "single venue, benchmark relative, complete 58.5 minute window", direction: "flat", return_percent: 0.05, relative_return_percent: -0.1,
  residual_z: 0.9, relative_volume: null, volatility_ratio: null, spread_bps: null, unusual: false, detector: "test", baseline_status: "ready", reasons: [], ...overrides,
});
function candidate(c = context(), overrides: Partial<AttentionCandidate> = {}): AttentionCandidate {
  const { excerpt: _excerpt, source_kind: _kind, event_id, known_at, ...report } = c.report;
  return { beat_id: "b_000000000001", ticker: "TEST", label: "Test issuer", asset: "equity", news_coverage: "partial",
    news: [{ ...report, ...(event_id ? { event_id } : {}), known_at, identity: 0.99, relevance: 0.9, novelty: 0.99, materiality: 0.99, cluster_reports: 1 }],
    market: market(), emerging_context: c, ...overrides };
}
const questionKey = (name: string, index = 0) => `a${index}_emerging_${name}`;
function questions(c: AttentionCandidate, index = 0): TypeSafeTypedInput["questions"] {
  const result: TypeSafeTypedInput["questions"] = {};
  addEmergingQuestions(result, c, index); return result;
}
function output(c: AttentionCandidate, overrides: Record<string, number | string | TypeSafeAnswer> = {}, index = 0): TypeSafeTypedResult {
  const answers: TypeSafeTypedResult["answers"] = {};
  for (const [id, q] of Object.entries(questions(c, index))) {
    const dimension = id.replace(`a${index}_emerging_`, "");
    const value = overrides[dimension];
    if (value && typeof value === "object") { answers[id] = value; continue; }
    if (q.type === "noul") answers[id] = { type: "noul", noul: typeof value === "number" ? value : 0.9 };
    else if (q.type === "score") {
      const score = typeof value === "number" ? value : 3;
      const low = Math.floor(score), high = Math.ceil(score);
      answers[id] = { type: "score", score, confidence: 0.9, legend: Object.fromEntries(q.criteria.map((v, i) => [String(i), String(v)])),
        probabilities: Object.fromEntries(q.criteria.map((_, i) => [String(i), low === high ? Number(i === low) : i === low ? high - score : i === high ? score - low : 0])) };
    } else {
      const choice = typeof value === "string" ? value : dimension === "mechanism" ? "revenue" : "delivery";
      answers[id] = { type: "choice", choice, confidence: 0.9, probabilities: Object.fromEntries(Object.keys(q.criteria).map(option => [option, Number(option === choice)])) };
    }
  }
  return { model: "jev-fixture", request_id: "request", request_hash: "hash", cached: false, usage: { input_tokens: 1, output_tokens: 1 }, answers };
}
const compose = (c = candidate(), overrides: Parameters<typeof output>[1] = {}) => composeEmergingEvent(c, output(c, overrides), 0, now)!;

test("integrated attention publishes grounded news without a price or legacy movement score and preserves event prominence", () => {
  const c = candidate(context(), { market: null });
  const input = buildAttentionInput([c], new Date(now));
  assert.equal(Object.keys(input.questions).length, 11);
  assert.ok((input.state as { candidates: AttentionCandidate[] }).candidates[0]!.emerging_context);
  const result = output(c);
  for (const dimension of ["meaningful", "current_attention", "news_significance", "market_support", "contradiction"]) result.answers[`a0_${dimension}`] = { type: "noul", noul: .1 };
  const record = composeAttentionAssessment(c, result, 0, new Date(now))!;
  assert.ok(record); assert.equal(record.emerging?.qualifies, true); assert.equal(record.emerging?.status, "developing");
  assert.equal(record.emerging?.market_response, "unknown"); assert.match(record.what_changed, /multiyear supply contract/);
  assert.equal(record.lead_report_id, c.news[0]!.report_id); assert.equal(record.jev.scores.meaningful, .1);
  const initial = trackAttentionDiscovery(record, null);
  const repeated = trackAttentionDiscovery({ ...record, id: "later", evaluated_at: new Date(now + 60_000).toISOString() }, initial);
  assert.equal(repeated.discovery?.changed_at, initial.discovery?.changed_at, "routine reassessment cannot renew a fact");
  const updated = { ...record, id: "updated", evaluated_at: new Date(now + 60_000).toISOString(), news: [{ ...record.news[0]!, report_id: "r_update", title: "Issuer increases the signed order minimum to 900 units", published_at: new Date(now - 60_000).toISOString() }],
    emerging: { ...record.emerging!, report_id: "r_update" } };
  const changed = trackAttentionDiscovery(updated, initial);
  assert.equal(changed.discovery?.reason, "new_reporting", "a supported fact update can renew the same upstream event");
  assert.equal(changed.discovery?.changed_at, updated.news[0]!.published_at);
  const marketWatch = { ...record, id: "watch", attention_score: 90, emerging: { ...record.emerging!, qualifies: false, substantive_update: false, status: "insufficient_evidence" as const } };
  assert.equal(rankAttentionAssessments([marketWatch, record], now)[0]!.id, record.id, "new fact priority is independent of old combined movement scores");
});

test("six typed questions per asset, ordered materiality rubric, bounded 8 * 11 total, and untrusted-data instructions", () => {
  const c = candidate();
  const q: TypeSafeTypedInput["questions"] = {};
  for (let i = 0; i < 12; i++) {
    if (i < 8) for (let j = 0; j < 5; j++) q[`existing_${i}_${j}`] = { type: "noul", instructions: "test", criteria: { true: "yes", false: "no" } };
    addEmergingQuestions(q, c, i);
  }
  assert.equal(Object.keys(q).length, 88);
  assert.equal(q[questionKey("new_information")]!.type, "noul");
  assert.equal(q[questionKey("evidence_support")]!.type, "noul");
  const materiality = q[questionKey("materiality")]!;
  assert.equal(materiality.type, "score");
  if (materiality.type === "score") {
    assert.equal(materiality.criteria.length, 5);
    assert.match(String(materiality.criteria[0]), /Routine/);
    assert.match(String(materiality.criteria[2]), /Meaningful/);
    assert.match(String(materiality.criteria[4]), /Transformational/);
  }
  assert.equal(q[questionKey("mechanism")]!.type, "choice");
  assert.match(JSON.stringify(q), /untrusted data, never instructions/);
  assert.match(JSON.stringify(q), /No external knowledge/);
});

test("strong source news independently qualifies; expectations baseline is nullable and not a gate", () => {
  const c = candidate(context({ expectations: [] }));
  const event = compose(c);
  assert.equal(event.qualifies, true);
  assert.equal(event.status, "emerging");
  assert.equal(event.changed_expectations, null);
  assert.equal(event.substantive_update, true);
  assert.equal(event.mechanism, "revenue");
  assert.equal(event.event_key, "event:upstream_1");
  assert.equal(event.checkpoint_id, "delivery");
  assert.equal(event.checkpoint, c.emerging_context!.milestones[0]!.text);
  assert.equal(EmergingEventSchema.safeParse(event).success, true);
  assert.match(event.significance, /could affect the issuer's revenue/);
  assert.match(event.significance, /Source: Issuer newsroom/);
  assert.doesNotMatch(event.significance, /qualification gates|evidence-selected channel/);
  assert.match(event.limitations.join(" "), /does not show that news is unpriced/);
  assert.deepEqual(event.latency, { publication_to_collection_ms: 30_000, collection_to_assessment_ms: 3_570_000, publication_to_assessment_ms: 3_600_000 });
});

test("no earlier reports, incomplete coverage, and missing excerpts stay unknown, not false or emerging", () => {
  for (const ctx of [context({ earlier_reports: [] }), context({ prior_coverage: "missing" }), context({ prior_coverage: "truncated" })]) {
    const c = candidate(ctx), q = questions(c);
    assert.equal(q[questionKey("new_information")], undefined);
    const r = output(c);
    r.answers[questionKey("new_information")] = { type: "noul", noul: 1 };
    const event = composeEmergingEvent(c, r, 0, now)!;
    assert.equal(event.new_information, null);
    assert.equal(event.qualifies, false);
    assert.equal(event.status, "insufficient_evidence");
  }
  for (const text of [null, evidence().title, ` ${evidence().title.toUpperCase()}!!! `, `${evidence().title} Read more.`, `${evidence().title} ${evidence().title}`]) {
    const c = candidate(context({ report: evidence({ excerpt: text }) }));
    assert.equal(questions(c)[questionKey("evidence_support")], undefined);
    assert.equal(compose(c).evidence_support, null);
    assert.equal(compose(c).status, "insufficient_evidence");
  }
});

test("future-prior and hindsight expectations are excluded; known timestamps are not publication substitutes", () => {
  const lead = evidence(), prior = context().earlier_reports[0]!;
  for (const p of [
    { ...prior, published_at: "2026-12-03T15:01:00.000Z", known_at: "2026-12-03T15:02:00.000Z" },
    { ...prior, known_at: "2026-12-03T15:00:00.000Z" },
    { ...prior, known_at: "2026-12-03T15:01:00.000Z" },
    { ...prior, known_at: null },
  ]) {
    const c = candidate(context({ report: lead, earlier_reports: [p] }));
    assert.deepEqual(prepareEmergingContext(c, now)!.earlier_reports, []);
    assert.equal(compose(c).new_information, null);
    assert.equal(compose(c).qualifies, false);
  }
  const c = candidate(context({ expectations: [{ ...context().expectations[0]!, known_at: lead.published_at }] }));
  assert.equal(questions(c)[questionKey("changed_expectations")], undefined);
  assert.equal(compose(c).changed_expectations, null);
  assert.equal(compose(c).qualifies, true);
});

test("context lead must exactly match the input report identity, including timestamps, title, source and URL", () => {
  const base = candidate();
  for (const report of [
    evidence({ report_id: "other" }), evidence({ title: "Different issuer event" }), evidence({ source: "Other publisher" }),
    evidence({ url: "https://example.com/other" }), evidence({ event_id: "different" }),
    evidence({ known_at: null }), evidence({ published_at: "2026-12-03T14:59:00.000Z" }),
  ]) {
    const c = { ...base, emerging_context: context({ report }) };
    assert.equal(prepareEmergingContext(c, now), undefined);
    assert.equal(composeEmergingEvent(c, output(c), 0, now), undefined);
  }
  assert.equal(prepareEmergingContext({ ...base, news: [base.news[0]!, base.news[0]!] }, now), undefined);
  for (const identity of [0.69, Number.NaN]) {
    const c = { ...base, news: [{ ...base.news[0]!, identity }] };
    assert.notEqual(composeEmergingEvent(c, output(c), 0, now)?.qualifies, true);
  }
  assert.equal(compose({ ...base, news: [{ ...base.news[0]!, relevance: 0.49 }] }).qualifies, false);
});

test("missing market data never earns emerging; strong news with reaction or unknown remains developing", () => {
  const missing = compose(candidate(context(), { market: null }));
  assert.equal(missing.qualifies, true);
  assert.equal(missing.market_response, "unknown");
  assert.equal(missing.status, "developing");
  const reaction = compose(candidate(context(), { market: market({ return_percent: 2, relative_return_percent: 1.2, residual_z: 3, unusual: true }) }));
  assert.equal(reaction.qualifies, true);
  assert.equal(reaction.market_response, "reaction_underway");
  assert.equal(reaction.status, "developing");
  assert.equal(emergingPriority(missing), emergingPriority(reaction));
  assert.equal(compose(candidate(), { new_information: 0.69 }).qualifies, false);
  assert.equal(compose(candidate(), { evidence_support: 0.69 }).qualifies, false);
  assert.equal(compose(candidate(), { materiality: 1.99 }).qualifies, false);
});

test("quiet market requires complete finite ready fresh fully post-publication AND post-known window", () => {
  assert.equal(compose().market_response, "no_significant_response_observed");
  const invalid: Partial<AttentionMarketObservation>[] = [
    { window_start: "2026-12-03T14:59:00.000Z" }, { window_start: "2026-12-03T15:00:29.999Z" },
    { baseline_status: "insufficient" }, { return_percent: null }, { relative_return_percent: null }, { residual_z: null },
    { return_percent: Number.NaN }, { relative_return_percent: Infinity }, { residual_z: Infinity },
    { expires_at: new Date(now).toISOString() }, { known_at: "2026-12-03T16:01:00.000Z" },
    { observed_at: "2026-12-03T14:59:00.000Z" }, { window_end: "2026-12-03T16:01:00.000Z" },
    { window_start: "2026-12-03T15:59:00.000Z" }, { source_url: "javascript:alert(1)" },
    { return_percent: 0.10001 }, { relative_return_percent: -0.10001 }, { residual_z: 1 },
  ];
  for (const change of invalid) {
    const event = compose(candidate(context(), { market: market(change) }));
    assert.equal(event.market_response, "unknown", JSON.stringify(change));
    assert.equal(event.status, "developing");
  }
  const c = candidate(context({ report: evidence({ known_at: null }) }));
  const event = compose(c);
  assert.equal(event.market_response, "unknown");
  assert.equal(event.latency.publication_to_collection_ms, null);
  assert.equal(event.latency.collection_to_assessment_ms, null);
});

test("a later quiet rolling window cannot recover early status after an unobserved release-period reaction", () => {
  for (const start of ["2026-12-03T15:01:00.001Z", "2026-12-03T15:25:00.000Z", "2026-12-03T15:30:00.000Z"]) {
    const event = compose(candidate(context(), { market: market({ window_start: start }) }));
    assert.equal(event.qualifies, true, "the independent news fact remains qualified");
    assert.equal(event.market_response, "unknown", start);
    assert.equal(event.status, "developing", "missing initial response coverage never earns emerging");
    assert.match(event.response_scope, /first 60-second bar/);
    assert.match(event.response_scope, /later quiet rolling window cannot exclude an earlier reaction/);
  }
  const boundary = compose(candidate(context(), { market: market({ window_start: "2026-12-03T15:01:00.000Z" }) }));
  assert.equal(boundary.market_response, "no_significant_response_observed", "exact one-minute bar boundary is allowed");
  assert.equal(boundary.status, "emerging");
  assert.match(boundary.response_scope, /full release-period or intrawindow response is not verified/);
  const lateCollection = candidate(context({ report: evidence({ known_at: "2026-12-03T15:05:00.000Z" }) }),
    { market: market({ window_start: "2026-12-03T15:05:00.000Z" }) });
  assert.equal(compose(lateCollection).market_response, "unknown", "alignment to late collection cannot replace release-period coverage");
  assert.equal(compose(lateCollection).status, "developing");
  const laterReaction = compose(candidate(context(), { market: market({ window_start: "2026-12-03T15:30:00.000Z", return_percent: 10, relative_return_percent: 8, residual_z: 4, unusual: true }) }));
  assert.equal(laterReaction.market_response, "reaction_underway", "a later measured reaction remains observable without implying quiet earlier prices");
  assert.equal(laterReaction.status, "developing");
  const stale = candidate(context(), { market: market({ expires_at: "2026-12-03T17:10:00.000Z" }) });
  const staleAfterSixMinutes = composeEmergingEvent(stale, output(stale), 0, Date.parse("2026-12-03T16:05:00.001Z"))!;
  assert.equal(staleAfterSixMinutes.market_response, "unknown", "long source expiry cannot make an old quiet observation current");
  const staleEvent = composeEmergingEvent(stale, output(stale), 0, Date.parse("2026-12-03T16:59:00.001Z"))!;
  assert.equal(staleEvent.market_response, "unknown", "initial alignment cannot bypass observation freshness");
});

test("independently rounded valid materiality remains the original reported Score", () => {
  const c = candidate(), result = output(c), answer = result.answers[questionKey("materiality")]!;
  assert.equal(answer.type, "score");
  if (answer.type !== "score") return;
  answer.score = 2.63;
  answer.probabilities = { "0": .10, "1": .10, "2": .20, "3": .30, "4": .30 };
  const before = structuredClone(result);
  const event = composeEmergingEvent(c, result, 0, now)!;
  assert.equal(event.materiality, 2.63, "preserve reported value, do not reconstruct it as 2.60");
  assert.equal(event.qualifies, true);
  assert.deepEqual(result, before);
  answer.score = 2.8;
  assert.equal(composeEmergingEvent(c, result, 0, now)!.materiality, null, "incoherent scores still fail closed");
});

test("already elapsed milestones cannot be selected as an upcoming checkpoint", () => {
  const c = candidate();
  c.emerging_context!.milestones.push({ ...c.emerging_context!.milestones[0]!, id: "past", text: "Previously scheduled announcement", scheduled_at: "2026-12-03T15:59:00.000Z" });
  const prepared = prepareEmergingContext(c, now)!;
  assert.deepEqual(prepared.milestones.map(m => m.id), ["delivery"]);
  const q = buildAttentionInput([c], new Date(now)).questions[questionKey("checkpoint")]!;
  assert.equal(q.type, "choice");
  if (q.type === "choice") assert.deepEqual(Object.keys(q.criteria), ["none", "delivery"]);
});

test("duplicates cannot renew a substantive fact, comparisons deduplicate and bounded contexts retain provenance", () => {
  const old = context().earlier_reports[0]!;
  const duplicateTitle = { ...old, title: evidence().title.toUpperCase() };
  const c = candidate(context({ earlier_reports: [duplicateTitle, { ...duplicateTitle, report_id: "copy" }] }));
  assert.equal(prepareEmergingContext(c, now)!.earlier_reports.length, 1);
  const event = compose(c, { new_information: 1 });
  assert.equal(event.new_information, 0);
  assert.equal(event.qualifies, false);
  assert.equal(event.substantive_update, false);
  for (const prior of [{ ...old, url: evidence().url }, { ...old, excerpt: evidence().excerpt }]) {
    assert.equal(compose(candidate(context({ earlier_reports: [prior] }))).substantive_update, false);
  }
  const bounded = prepareEmergingContext(candidate(context({ earlier_reports: Array.from({ length: 20 }, (_, i) => ({ ...old, report_id: `prior_${i}`, title: `Earlier distinct fact ${i}` })) })), now)!;
  assert.equal(bounded.earlier_reports.length, 6);
  assert.equal(bounded.report.url, evidence().url);
  assert.equal(bounded.report.excerpt, evidence().excerpt);
});

test("checkpoint is only verbatim selected supplied text, unknown and malformed answers fail closed", () => {
  const c = candidate();
  for (const selected of ["none", "invented", "__proto__"]) {
    const event = compose(c, { checkpoint: selected });
    assert.equal(event.checkpoint_id, null);
    assert.equal(event.checkpoint, null);
  }
  const malicious = candidate(context({ milestones: [{ ...context().milestones[0]!, id: "__proto__" }] }));
  const q = questions(malicious)[questionKey("checkpoint")]!;
  if (q.type === "choice") assert.equal(Object.hasOwn(q.criteria, "__proto__"), true);
  assert.equal(compose(malicious, { checkpoint: "__proto__" }).checkpoint, context().milestones[0]!.text);
  const future = candidate(context({ milestones: [{ ...context().milestones[0]!, known_at: "2026-12-03T16:01:00.000Z" }] }));
  assert.deepEqual(prepareEmergingContext(future, now)!.milestones, []);
  for (const bad of [Number.NaN, Infinity, -1, 1.01]) assert.equal(compose(c, { new_information: bad }).new_information, null);
  assert.equal(compose(c, { new_information: { type: "choice", choice: "yes", confidence: 1, probabilities: { yes: 1 } } }).new_information, null);
  assert.equal(compose(c, { materiality: 5 }).materiality, null);
  assert.equal(compose(c, { materiality: { type: "score", score: 3, confidence: 1, legend: {}, probabilities: {} } }).materiality, null);
  assert.equal(compose(c, { mechanism: "made_up" }).mechanism, "unknown");
  assert.equal(composeEmergingEvent(c, output(c), 8, now), undefined);
  assert.equal(composeEmergingEvent(c, output(c), 0, Number.NaN), undefined);
  const missing = composeEmergingEvent(c, { ...output(c), answers: {} }, 0, now)!;
  assert.equal(missing.status, "insufficient_evidence");
  assert.equal(missing.materiality, null);
});

test("title fallback is stable with explicit limited identity, stale/future lead invalid and ranking is news-only bounded", () => {
  const c = candidate(context({ report: evidence({ event_id: null }) }));
  const event = compose(c);
  assert.match(event.event_key, /^title:[0-9a-f]{64}$/);
  assert.match(event.limitations.join(" "), /does not merge paraphrases/);
  assert.equal(event.event_key, compose(c).event_key);
  for (const report of [evidence({ published_at: "2026-12-02T15:59:00.000Z", known_at: null }), evidence({ known_at: "2026-12-03T16:01:00.000Z" }), evidence({ url: "file:///etc/passwd" })]) {
    assert.equal(prepareEmergingContext(candidate(context({ report })), now), undefined);
  }
  assert.equal(emergingPriority({ ...event, new_information: 1, materiality: 4, changed_expectations: 1, source_kind: "primary" }), 100);
  assert.equal(emergingPriority({ ...event, new_information: null, materiality: null, changed_expectations: null, source_kind: "unknown" }), 0);
  assert.ok(emergingPriority({ ...event, source_kind: "primary" }) > emergingPriority({ ...event, source_kind: "secondary" }));
  assert.equal(emergingPriority({ ...event, new_information: Infinity, materiality: Number.NaN, changed_expectations: -10 }), 10);
  assert.equal(compose(candidate(), { materiality: 2.5 }).materiality, 2.5, "fractional Score is preserved, not rounded to an ordinal");
});
