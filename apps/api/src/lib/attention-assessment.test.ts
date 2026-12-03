import assert from "node:assert/strict";
import { test } from "node:test";
import { AttentionAssessmentQuerySchema, AttentionAssessmentSchema, type AttentionCandidate, type AttentionMarketObservation, type AttentionNewsObservation } from "@rarebird/contracts";
import { buildAttentionInput, candidateFingerprint, composeAttentionAssessment, prepareAttentionCandidate, rankAttentionAssessments } from "./attention-assessment.js";
import { discoveryPriority, trackAttentionDiscovery } from "./attention-discovery.js";
import type { TypeSafeResult } from "./typesafe.js";

const now = "2026-12-03T16:00:00.000Z";
const market = (overrides: Partial<AttentionMarketObservation> = {}): AttentionMarketObservation => ({
  id: "m_1", observed_at: "2026-12-03T15:59:00.000Z", known_at: "2026-12-03T15:59:30.000Z",
  window_start: "2026-12-03T15:30:00.000Z", window_end: "2026-12-03T15:59:00.000Z", expires_at: "2026-12-03T16:10:00.000Z",
  source: "Measured venue", source_url: "https://example.com/market", scope: "single venue, 29 minute window", direction: "up",
  return_percent: 3, relative_return_percent: 2, residual_z: 3, relative_volume: 2, volatility_ratio: null, spread_bps: null,
  unusual: true, detector: "residual-test", baseline_status: "ready", reasons: ["Measured relative move"], ...overrides,
});
const news = (overrides: Partial<AttentionNewsObservation> = {}): AttentionNewsObservation => ({
  report_id: "r_1", title: "Issuer announces a material development", url: "https://example.com/news", source: "Publisher",
  published_at: "2026-12-03T15:00:00.000Z", known_at: "2026-12-03T15:05:00.000Z",
  identity: 0.99, relevance: 0.95, novelty: 0.9, materiality: 0.9, cluster_reports: 2, ...overrides,
});
const candidate = (overrides: Partial<AttentionCandidate> = {}): AttentionCandidate => ({
  beat_id: "b_000000000001", ticker: "TEST", label: "Test Company", asset: "equity", market: market(), news: [news()], news_coverage: "partial", ...overrides,
});
const output = (overrides: Record<string, number> = {}, indices = [0]): TypeSafeResult => ({
  model: "jev-fixture", request_hash: "request-sha256", request_id: "provider-request", cached: false,
  usage: { input_tokens: 100, output_tokens: 5 },
  answers: Object.fromEntries(indices.flatMap(i => Object.entries({ meaningful: 0.9, current_attention: 0.8, news_significance: 0.9, market_support: 0.85, contradiction: 0.1, ...overrides })
    .map(([key, value]) => [`a${i}_${key}`, { type: "noul" as const, noul: value }]))),
});
const compose = (c: AttentionCandidate, values: Record<string, number> = {}) => composeAttentionAssessment(c, output(values), 0, now)!;

test("combined JSON input has measured market AND deduplicated independent news with bounded Noul questions", () => {
  const a = candidate({ news: [news(), news({ report_id: "r_copy" }), news({ report_id: "r_2", title: "A separate development", url: "https://example.com/separate" })] });
  const input = buildAttentionInput(Array.from({ length: 12 }, () => a), now);
  assert.equal(Object.keys(input.questions).length, 40);
  const state = JSON.parse(JSON.stringify(input)).state;
  assert.equal(state.candidates.length, 8);
  assert.equal(state.candidates[0].market.residual_z, 3);
  assert.equal(state.candidates[0].market.volatility_ratio, null);
  assert.equal(state.candidates[0].news.length, 2);
  assert.notEqual(state.candidates[0].news[0].title, state.candidates[0].news[1].title);
  assert.equal(state.candidates[0].news_coverage, "partial");
  const copiedLater = prepareAttentionCandidate(candidate({ news: [news(), news({ report_id: "r_copy", published_at: "2026-12-03T15:40:00.000Z", known_at: "2026-12-03T15:41:00.000Z" })] }), now);
  assert.equal(copiedLater.news.length, 1);
  assert.equal(copiedLater.news[0]!.published_at, news().published_at, "exact copying cannot refresh publication age");
  for (const q of Object.values(input.questions)) assert.equal(q.type, "noul");
  assert.match(JSON.stringify(input), /not assume reports share a theme/);
  assert.match(JSON.stringify(input), /never makes an unusual measured move meaningless/);
});

test("finding distinguishes news-supported, unexplained, no observed response and contradictory evidence", () => {
  assert.equal(compose(candidate()).finding, "news_supported_move");
  assert.equal(compose(candidate({ news: [] }), { meaningful: 0.05, current_attention: 0.05, news_significance: 0, market_support: 0 }).finding, "unexplained_move");
  assert.equal(compose(candidate({ market: market({ direction: "flat", unusual: false, return_percent: 0, relative_return_percent: 0.02, residual_z: 0.2 }) }), { market_support: 0.1 }).finding, "news_without_response");
  assert.equal(compose(candidate(), { contradiction: 0.9 }).finding, "conflicting_evidence");
  assert.equal(compose(candidate({ market: null })).finding, "news_only");
  assert.equal(compose(candidate({ market: market({ unusual: false }), news: [] })).finding, "market_watch");
});

test("no-response requires complete baseline AND complete market window after publication AND known time", () => {
  const flat = market({ direction: "flat", unusual: false, return_percent: 0, relative_return_percent: 0.02, residual_z: 0.2 });
  for (const c of [
    candidate({ market: { ...flat, baseline_status: "insufficient" } }),
    candidate({ market: { ...flat, window_start: "2026-12-03T15:02:00.000Z" } }),
    candidate({ market: flat, news: [news({ known_at: null })] }),
    candidate({ market: flat, news: [news({ published_at: "2026-12-03T15:40:00.000Z", known_at: "2026-12-03T15:41:00.000Z" })] }),
    candidate({ market: { ...flat, return_percent: null } }),
    candidate({ market: { ...flat, relative_return_percent: null } }),
    candidate({ market: { ...flat, residual_z: null } }),
    candidate({ market: { ...flat, return_percent: 0.11 } }),
    candidate({ market: { ...flat, relative_return_percent: -0.11 } }),
    candidate({ market: { ...flat, residual_z: 1 } }),
  ]) assert.notEqual(compose(c, { market_support: 0.01 }).finding, "news_without_response");
  const quietNonzero = compose(candidate({ market: { ...flat, direction: "up", return_percent: 0.08, relative_return_percent: -0.1, residual_z: 0.99 } }), { market_support: 0.1 });
  assert.equal(quietNonzero.finding, "news_without_response");
  assert.match(quietNonzero.limitations.join(" "), /descriptive heuristic/);
  const before = candidate({ market: market({ window_start: "2026-12-03T14:50:00.000Z" }) });
  assert.equal(compose(before).finding, "unexplained_move", "high model support cannot bypass temporal gate");
});

test("missing, stale, future and unsafe data are excluded without suppressing valid unusual moves", () => {
  const excludedNews = [
    news({ published_at: "2026-12-02T15:59:59.000Z", known_at: null }),
    news({ report_id: "future", published_at: "2026-12-03T16:01:00.000Z", known_at: null }),
    news({ report_id: "future-known", known_at: "2026-12-03T16:01:00.000Z" }),
    news({ report_id: "unsafe", url: "javascript:alert(1)" }),
    news({ report_id: "invalid-prob", identity: Number.NaN }),
  ];
  const a = compose(candidate({ news: excludedNews }), { news_significance: 0 });
  assert.equal(a.finding, "unexplained_move"); assert.deepEqual(a.news, []);
  assert.equal(composeAttentionAssessment(candidate({ market: null, news: excludedNews }), output(), 0, now), null);
  for (const m of [market({ expires_at: now }), market({ observed_at: "2026-12-03T14:00:00.000Z" }),
    market({ known_at: "2026-12-03T16:01:00.000Z" }), market({ source_url: "file:///tmp/private" }),
    market({ window_end: "2026-12-03T16:01:00.000Z" })]) {
    const result = compose(candidate({ market: m }));
    assert.equal(result.market, null); assert.equal(result.finding, "news_only");
  }
  assert.equal(composeAttentionAssessment(candidate({ market: null, news: [] }), output(), 0, now), null);
});

test("primary prose is asset-specific, rounded and free of raw measurement timestamps", () => {
  const a = compose(candidate({ label: "Bitcoin", market: market({ return_percent: 1.234567891, window_start: "2026-12-03T14:59:00.000Z" }) }));
  assert.match(a.what_changed, /Bitcoin moved up 1\.23% over the measured hour/);
  assert.match(a.what_changed, /^“Issuer announces a material development” — Publisher/);
  assert.doesNotMatch(a.what_changed + a.why_now, /2026-12-03T|1\.234567891|single venue/);
  assert.match(a.why_now, /Jev rates the combined/);
  assert.match(a.why_now, /baseline|benchmark/);
});

test("unknown coverage, null observations, exact provenance and explicit heuristic score survive composition", () => {
  const result = compose(candidate({ news: [news({ known_at: null })], news_coverage: "unknown" }));
  assert.equal(result.news_coverage, "unknown"); assert.equal(result.market!.spread_bps, null);
  assert.equal(result.news[0]!.known_at, null);
  assert.equal(result.jev.model, "jev-fixture"); assert.equal(result.jev.request_hash, "request-sha256");
  assert.equal(result.jev.request_id, "provider-request"); assert.equal(result.jev.scores.current_attention, 0.8);
  assert.equal(result.score_kind, "heuristic_attention_not_probability");
  assert.equal(result.policy, "combined-asset-attention"); assert.equal(result.version, "1");
  assert.match(result.limitations.join(" "), /unknown/);
  assert.match(result.limitations.join(" "), /not evidence that no news exists/);
  assert.match(result.why_now, /has not established/);
  assert.equal(AttentionAssessmentSchema.safeParse(result).success, true);
});

test("invalid or missing probabilities fail closed; low combined score does not erase unexplained watch", () => {
  for (const invalid of [Number.NaN, Infinity, -0.1, 1.1]) assert.equal(composeAttentionAssessment(candidate(), output({ meaningful: invalid }), 0, now), null);
  const missing = output(); delete missing.answers.a0_meaningful;
  assert.equal(composeAttentionAssessment(candidate(), missing, 0, now), null);
  const c = candidate({ news: [] });
  const low = compose(c, { meaningful: 0, current_attention: 0, news_significance: 0, market_support: 0, contradiction: 0 });
  assert.equal(low.attention_score, 0); assert.equal(low.finding, "unexplained_move");
});

test("uncalibrated publish floor suppresses low-attention news but never erases independent move watches", () => {
  for (const c of [candidate({ market: null }), candidate({ market: market({ unusual: false }) })]) {
    for (const scores of [{ meaningful: 0.49 }, { current_attention: 0.49 }] as Record<string, number>[])
      assert.equal(composeAttentionAssessment(c, output(scores), 0, now), null);
    const boundary = compose(c, { meaningful: 0.5, current_attention: 0.5 });
    assert.ok(boundary);
    assert.match(boundary.limitations.join(" "), /uncalibrated heuristic floor/);
  }
  assert.equal(compose(candidate({ news: [] }), { meaningful: 0, current_attention: 0, news_significance: 0, market_support: 0, contradiction: 0 }).finding, "unexplained_move");
});

test("invalidation identifies observable changes specific to each finding", () => {
  const quiet = market({ direction: "up", unusual: false, return_percent: 0.05, relative_return_percent: 0.02, residual_z: 0.2 });
  const cases = [
    [compose(candidate()), /loses or reverses the measured support/],
    [compose(candidate({ news: [] })), /deviation normalizes or reverses/],
    [compose(candidate({ market: quiet }), { market_support: 0.1 }), /shows a clear measured response/],
    [compose(candidate(), { contradiction: 0.9 }), /resolve the identified conflict/],
    [compose(candidate({ market: null })), /report is corrected or withdrawn/],
    [compose(candidate({ market: quiet, news: [] })), /corrected market data invalidates/],
  ] as const;
  for (const [assessment, pattern] of cases) assert.match(assessment.invalidation, pattern);
});

test("expiry is bounded by every input, 24h publication freshness and evaluation lifetime", () => {
  assert.equal(compose(candidate()).expires_at, "2026-12-03T16:10:00.000Z");
  const nearlyOld = news({ published_at: "2026-12-02T16:02:00.000Z", known_at: "2026-12-02T16:03:00.000Z" });
  assert.equal(compose(candidate({ news: [nearlyOld] })).expires_at, "2026-12-03T16:02:00.000Z");
  assert.equal(compose(candidate({ market: null })).expires_at, "2026-12-03T16:15:00.000Z");
  assert.equal(compose(candidate({ market: market({ observed_at: "2026-12-03T15:01:00.000Z", window_start: "2026-12-03T14:30:00.000Z", window_end: "2026-12-03T15:01:00.000Z", known_at: "2026-12-03T15:01:30.000Z" }) })).expires_at, "2026-12-03T16:01:00.000Z");
});

test("fingerprints and ranking are deterministic and rank winners are not relabelled freshest", () => {
  const a = candidate({ news: [news(), news({ report_id: "second", title: "Different report", url: "https://example.com/second" })] });
  assert.equal(candidateFingerprint(a), candidateFingerprint({ ...a, news: [...a.news].reverse() }));
  assert.equal(candidateFingerprint(candidate()), candidateFingerprint(candidate({ news: [news(), news({ report_id: "r_copy" })] })));
  assert.equal(candidateFingerprint(candidate()), candidateFingerprint(candidate({ market: market({ known_at: "2026-12-03T15:59:45.000Z" }) })), "synthetic market fetch time does not cause re-evaluation");
  assert.notEqual(compose(candidate()).input_hash, compose(candidate({ market: market({ known_at: "2026-12-03T15:59:45.000Z" }) })).input_hash, "full evidence hash still preserves exact fetch time");
  const high = compose(candidate({ beat_id: "b_000000000002" }));
  const low = compose(candidate({ beat_id: "b_000000000001", news: [news({ published_at: "2026-12-03T15:50:00.000Z", known_at: "2026-12-03T15:51:00.000Z" })] }), { current_attention: 0.1 });
  assert.deepEqual(rankAttentionAssessments([low, high]), rankAttentionAssessments([high, low]));
  assert.equal(rankAttentionAssessments([low, high])[0]!.beat_id, high.beat_id);
  assert.equal(rankAttentionAssessments([{ ...high, beat_id: "b_2" }, { ...high, beat_id: "b_1" }])[0]!.beat_id, "b_1");
  assert.deepEqual([low, high].map(x => x.news[0]!.published_at), ["2026-12-03T15:50:00.000Z", "2026-12-03T15:00:00.000Z"]);
});

test("empty candidates preserve original batch indices; news bounded and query defaults validated", () => {
  const empty = candidate({ market: null, news: [] });
  const input = buildAttentionInput([empty, candidate()], now);
  assert.equal(Object.keys(input.questions).length, 5);
  assert.ok(input.questions.a1_meaningful); assert.equal(input.questions.a0_meaningful, undefined);
  const many = Array.from({ length: 20 }, (_, i) => news({ report_id: `r_${i}`, title: `Distinct story ${i}`, url: `https://example.com/${i}` }));
  assert.equal(prepareAttentionCandidate(candidate({ news: many }), now).news.length, 6);
  assert.deepEqual(AttentionAssessmentQuerySchema.parse({}), { limit: 20 });
  for (const limit of [0, 51, "not-a-number"]) assert.equal(AttentionAssessmentQuerySchema.safeParse({ limit }).success, false);
});


test("reassessment and rolling timestamps do not turn an unchanged watch into a new discovery", () => {
  const initial = trackAttentionDiscovery(compose(candidate()), null);
  const later = { ...compose(candidate()), market: market({ id: "next_tick", observed_at: "2026-12-03T16:01:00Z", known_at: "2026-12-03T16:01:00Z", return_percent: 3.1 }), id: "new_assessment_id", evaluated_at: "2026-12-03T16:02:00Z" };
  const ongoing = trackAttentionDiscovery(later, initial);
  assert.equal(ongoing.discovery!.changed_at, initial.discovery!.changed_at);
  assert.deepEqual(ongoing.discovery!.anchor, initial.discovery!.anchor);
  assert.equal(ongoing.attention_score, later.attention_score);
  const accumulated = trackAttentionDiscovery({ ...later, market: { ...later.market!, return_percent: 3.8 } }, ongoing);
  assert.equal(accumulated.discovery!.reason, "market_change");
  assert.equal(Date.parse(accumulated.discovery!.changed_at), Date.parse(later.market!.observed_at));
});

test("copied, removed and late reporting cannot rejuvenate an existing development", () => {
  const initial = trackAttentionDiscovery(compose(candidate({ market: null })), null);
  const copy = compose(candidate({ market: null, news: [news({ report_id: "copy", title: "ISSUER announces a material development!", published_at: "2026-12-03T15:50:00Z", known_at: "2026-12-03T15:51:00Z" })] }));
  assert.equal(trackAttentionDiscovery(copy, initial).discovery!.changed_at, initial.discovery!.changed_at);
  const late = compose(candidate({ market: null, news: [news({ title: "Different but older reporting", published_at: "2026-12-03T14:00:00Z", known_at: "2026-12-03T15:55:00Z" })] }));
  assert.equal(trackAttentionDiscovery(late, initial).discovery!.changed_at, initial.discovery!.changed_at);
  const update = compose(candidate({ market: null, news: [news({ title: "Issuer corrects its financial results", published_at: "2026-12-03T15:50:00Z", known_at: "2026-12-03T15:51:00Z" })] }));
  const changed = trackAttentionDiscovery(update, initial);
  assert.equal(changed.discovery!.reason, "new_reporting");
  assert.equal(Date.parse(changed.discovery!.changed_at), Date.parse(update.news[0]!.published_at));
  const removed = trackAttentionDiscovery({ ...update, news: [] }, changed);
  assert.equal(removed.discovery!.changed_at, changed.discovery!.changed_at);
});

test("fresh qualified discoveries can lead persistent high scores without changing or hiding raw judgments", () => {
  const at = Date.parse(now), base = compose(candidate({ market: null }));
  const fresh = { ...base, beat_id: "new_asset", attention_score: 70, discovery: { tracked_since: now, changed_at: now, reason: "new_reporting" as const, report_keys: [], anchor: null } };
  const old = { ...fresh, beat_id: "ongoing_major", attention_score: 95, discovery: { ...fresh.discovery, changed_at: "2026-12-03T12:00:00Z" } };
  const ranked = rankAttentionAssessments([old, fresh], at);
  assert.deepEqual(ranked.map(r => r.beat_id), ["new_asset", "ongoing_major"]);
  assert.equal(ranked[1]!.attention_score, 95);
  assert.equal(ranked.length, 2);
  assert.ok(discoveryPriority(old, at) < discoveryPriority(fresh, at));
  assert.equal(rankAttentionAssessments([fresh, old], at)[0]!.beat_id, "new_asset");
});


test("a different headline in the same persisted event does not become a new discovery", () => {
  const initial = trackAttentionDiscovery(compose(candidate({ market: null, news: [news({ event_id: "event_stable" })] })), null);
  const rewrite = compose(candidate({ market: null, news: [news({ event_id: "event_stable", report_id: "different_publisher", title: "A reworded headline about the same development", published_at: "2026-12-03T15:50:00Z", known_at: "2026-12-03T15:51:00Z" })] }));
  assert.equal(trackAttentionDiscovery(rewrite, initial).discovery!.changed_at, initial.discovery!.changed_at);
});


test("small price reversals during an ongoing volume watch do not restart discovery", () => {
  const initial = trackAttentionDiscovery(compose(candidate({ market: market({ return_percent: .01, relative_return_percent: .01, direction: "up" }) })), null);
  const next = { ...initial, evaluated_at: "2026-12-03T16:02:00Z", market: { ...initial.market!, observed_at: "2026-12-03T16:01:00Z", known_at: "2026-12-03T16:01:00Z", return_percent: -.01, relative_return_percent: -.01, direction: "down" as const } };
  assert.equal(trackAttentionDiscovery(next, initial).discovery!.changed_at, initial.discovery!.changed_at);
});


test("attention leads with the strongest material development instead of a newer routine headline", () => {
  const material = news({ report_id: "earnings", title: "Issuer cuts its annual profit outlook", source: "Results wire", novelty: .95, materiality: .95 });
  const routine = news({ report_id: "latest", title: "Issuer shares edge lower in afternoon trade", source: "Market wrap", published_at: "2026-12-03T15:10:00.000Z", known_at: "2026-12-03T15:11:00.000Z", novelty: .1, materiality: .1 });
  const a = compose(candidate({ news: [routine, material], market: market({ return_percent: -.15 }) }));
  assert.match(a.what_changed, /^“Issuer cuts its annual profit outlook” — Results wire/);
  assert.equal(a.lead_report_id, "earnings");
  assert.ok(a.what_changed.slice(0, 155).includes("cuts its annual profit outlook"));
  assert.match(a.what_changed, /moved down 0\.15%/);
  assert.deepEqual(a.news.map(n => n.report_id), ["latest", "earnings"], "selecting a lead does not reorder retained evidence");
  assert.equal(a.jev.scores.news_significance, .9);
});

test("small price changes cannot obscure independent volume and liquidity watches", () => {
  const common = { return_percent: -.15, relative_return_percent: .01, residual_z: .1, window_start: "2026-12-03T15:54:00.000Z" };
  const volume = compose(candidate({ news: [], market: market({ ...common, relative_volume: 3 }) }), { news_significance: 0 });
  assert.match(volume.what_changed, /^Test Company trading volume was 3 times its stated baseline over the measured 5-minute window/);
  assert.match(volume.what_changed, /moved down 0\.15%/);
  assert.equal(volume.lead_report_id, null);
  const liquidity = compose(candidate({ news: [news({ materiality: .1 })], market: market({ ...common, relative_volume: 1, spread_bps: 23 }) }), { news_significance: .1 });
  assert.match(liquidity.what_changed, /^Test Company's observed quote spread was 23 basis points, flagging a liquidity watch/);
  assert.equal(liquidity.lead_report_id, null);
  assert.doesNotMatch(liquidity.what_changed, /move stands out|Issuer announces/);
});

test("report-only findings show the actual development without inventing a response", () => {
  const a = compose(candidate({ market: null, news: [news({ title: "Issuer recalls a product after safety review" })] }));
  assert.match(a.what_changed, /^“Issuer recalls a product after safety review” — Publisher\.$/);
  assert.equal(a.lead_report_id, "r_1");
  assert.match(a.why_now, /Current market data is unavailable/);
  assert.doesNotMatch(a.what_changed, /moved|without a valid current market|reporting deserves/);
  const conflicting = compose(candidate({ market: null }), { contradiction: .9 });
  assert.match(conflicting.why_now, /Jev flags conflicting evidence/);
  assert.doesNotMatch(conflicting.what_changed, /caused|confirms/);
});

test("missing metrics and broad movement screens cannot become invented statistical explanations", () => {
  const unknown = compose(candidate({ news: [], market: market({ return_percent: null, relative_return_percent: null, residual_z: null, relative_volume: null }) }));
  assert.match(unknown.what_changed, /without a quantified price change/);
  assert.doesNotMatch(unknown.what_changed, /0%|volume was|deviations/);
  const broad = compose(candidate({ news: [], market: market({ baseline_status: "insufficient", residual_z: 4, relative_volume: null, relative_return_percent: -.8, return_percent: -.15 }) }));
  assert.match(broad.what_changed, /-0\.8 percentage points against its stated benchmark/);
  assert.doesNotMatch(broad.what_changed, /fitted baseline|deviations/);
  assert.match(broad.limitations.join(" "), /not a validated statistical anomaly/);
});
