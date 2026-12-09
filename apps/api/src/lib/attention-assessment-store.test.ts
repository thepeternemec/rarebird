import assert from "node:assert/strict";
import { test } from "node:test";
import type { Sql } from "@rarebird/db";
import { AttentionAssessmentFeedResponseSchema, type AttentionCandidate, type StockScreenResult } from "@rarebird/contracts";
import { buildAttentionInput, candidateFingerprint, composeAttentionAssessment } from "./attention-assessment.js";
import { cryptoAttentionObservations, stockAttentionObservation } from "./attention-assessment-sources.js";
import { readAttentionAssessments, runAttentionAssessments, selectAttentionBatch } from "./attention-assessment-store.js";
import type { TypeSafeResult } from "./typesafe.js";

const now = Date.parse("2026-12-03T16:30:00Z"), at = (delta = 0) => new Date(now + delta).toISOString();
const candidate = (id = "b_bb964843350e", move = true): AttentionCandidate => ({ beat_id: id, asset: "crypto", ticker: "BTC", label: "Bitcoin",
  market: move ? { id: `market:${id}`, observed_at: at(-1000), known_at: at(), window_start: at(-3601000), window_end: at(-1000), expires_at: at(299000),
    source: "CoinGecko", source_url: "https://www.coingecko.com", scope: "Hourly movement heuristic", direction: "up", return_percent: 2, relative_return_percent: null,
    residual_z: null, relative_volume: null, volatility_ratio: null, spread_bps: null, unusual: true, detector: "movement-test", baseline_status: "insufficient", reasons: [] } : null,
  news: move ? [] : [{ report_id: `report:${id}`, title: "A new asset-specific network update", source: "Publisher", url: "https://example.com/update", published_at: at(-3600_000), known_at: at(-3500_000),
    identity: .98, relevance: .95, novelty: .9, materiality: .9, cluster_reports: 1 }], news_coverage: "Bounded stored mappings, not exhaustive" });
const result = (rows: AttentionCandidate[]): TypeSafeResult => ({ model: "jev-1.14.0", request_hash: "request-test", request_id: "test", cached: false,
  usage: { input_tokens: 200, output_tokens: 20 }, answers: Object.fromEntries(Object.keys(buildAttentionInput(rows, at()).questions).map(key => [key, { type: "noul", noul: .8 }])) });

test("broad crypto movement is independent of news and honestly lacks a historical baseline", () => {
  const rows = cryptoAttentionObservations([{ id: "bitcoin", symbol: "BTC", name: "Bitcoin", observed_at: at(-1000), change_1h: .01234, change_24h: .03 }], "https://www.coingecko.com", now);
  const btc = [...rows.values()][0]!;
  assert.equal(btc.unusual, true); assert.equal(btc.return_percent, 1.234); assert.equal(btc.baseline_status, "insufficient"); assert.equal(btc.relative_volume, null);
  const c = { ...candidate(), market: btc };
  const assessment = composeAttentionAssessment(c, result([c]), 0, at())!;
  assert.equal(assessment.finding, "unexplained_move"); assert.ok(assessment.market, "the real source observation survives input validation");
  assert.equal(assessment.news.length, 0);
  assert.equal(cryptoAttentionObservations([{ id: "unrelated-bitcoin", symbol: "BTC", name: "Unrelated Bitcoin", observed_at: at(-1000), change_1h: .1, change_24h: .3 }], "https://www.coingecko.com", now).size, 0);
  assert.equal(cryptoAttentionObservations([{ id: "bitcoin", symbol: "BTC", name: "Bitcoin", observed_at: at(1), change_1h: .1, change_24h: .3 }], "https://www.coingecko.com", now).size, 0);
});

test("crypto movement uses pinned IDs despite name drift and refuses same-name impostors or unresolved catalog entries", () => {
  const row = { id: "sui", symbol: "RENAMED", name: "Provider display name changed", observed_at: at(-1000), change_1h: .02, change_24h: .03 };
  const linked = [...cryptoAttentionObservations([row], "https://www.coingecko.com", now).values()];
  assert.equal(linked.length, 1); assert.match(linked[0]!.scope, /Pinned CoinGecko provider ID/);
  assert.equal(cryptoAttentionObservations([{ ...row, id: "unrelated-sui", symbol: "SUI", name: "Sui" }], "https://www.coingecko.com", now).size, 0);
  assert.equal(cryptoAttentionObservations([{ ...row, id: "dash", symbol: "DASH", name: "Dash" }], "https://www.coingecko.com", now).size, 0);
});

test("a stablecoin does not become unusual merely because Bitcoin moved, but a large own move remains eligible", () => {
  const rows = [
    { id: "bitcoin", symbol: "BTC", name: "Bitcoin", observed_at: at(-1000), change_1h: -.02, change_24h: -.03 },
    { id: "paypal-usd", symbol: "PYUSD", name: "PayPal USD", observed_at: at(-1000), change_1h: .0003, change_24h: 0 },
  ];
  const quiet = [...cryptoAttentionObservations(rows, "https://www.coingecko.com", now).values()].find(r => r.id.includes("crypto:") && r.return_percent === .03)!;
  assert.ok(quiet); assert.equal(quiet.unusual, false); assert.equal(quiet.relative_return_percent, null);
  const depeg = [...cryptoAttentionObservations([rows[0]!, { ...rows[1]!, change_1h: -.015 }], "https://www.coingecko.com", now).values()].find(r => r.return_percent === -1.5)!;
  assert.ok(depeg); assert.equal(depeg.unusual, true); assert.equal(depeg.relative_return_percent, null);
});

test("stock volume can independently flag attention while held or stale data cannot", () => {
  const row: StockScreenResult = { symbol: "AAPL", label: "Apple", beat_id: "b_test", state: "quiet", reason: "fixture", metrics: {
    measured_at: at(-1000), window_minutes: 5, price: 200, benchmark_price: 500, asset_return_bps: 1, benchmark_return_bps: 0, relative_return_bps: 1,
    residual_z: .1, relative_volume: 3, spread_bps: 2, beta: 1, baseline_samples: 60, baseline_end_at: at(-301000), quote_at: at(-1000) } };
  assert.equal(stockAttentionObservation(row, "Alpaca iex", now)?.unusual, true);
  assert.equal(stockAttentionObservation({ ...row, state: "data_hold" }, "Alpaca iex", now), null);
  const wide = stockAttentionObservation({ ...row, state: "data_hold", reason_code: "wide_spread", metrics: { ...row.metrics!, spread_bps: 20, relative_volume: 1 } }, "Alpaca iex", now);
  assert.equal(wide?.unusual, true, "valid measured wide liquidity can deserve investigation even when it holds a tradable setup");
  assert.match(wide!.reasons.join(" "), /liquidity watch/);
  assert.equal(stockAttentionObservation(row, "Alpaca iex", now + 150_000), null);
});

test("batch keeps independent moves and news-led assets, rotates fairly, and blocks ambiguous retries", () => {
  const moves = Array.from({ length: 10 }, (_, n) => candidate(`move_${n}`));
  const news = Array.from({ length: 10 }, (_, n) => candidate(`news_${n}`, false));
  const first = selectAttentionBatch([...news, ...moves], [], now);
  assert.equal(first.length, 8); assert.equal(first.filter(c => c.market?.unusual).length, 4);
  const attempts = first.map(c => ({ beat_id: c.beat_id, input_hash: candidateFingerprint(c), attempted_at: at(), attempt_status: "succeeded", expires_at: at(300000) }));
  const second = selectAttentionBatch([...news, ...moves], attempts, now);
  assert.ok(second.every(c => !first.includes(c)));
  const failed = [{ ...attempts[0]!, attempt_status: "failed", attempted_at: at(-3600_000) }];
  assert.equal(selectAttentionBatch([first[0]!], failed, now).length, 0, "same failed fingerprint never automatically retries");
  assert.equal(selectAttentionBatch([candidate("only_move")], [], now).length, 1);
});

test("strong current moves are reassessed without starving rotating unassessed assets", () => {
  const strong = { ...candidate("z_strong"), market: { ...candidate().market!, return_percent: 6 } };
  const tail: AttentionCandidate[] = Array.from({ length: 20 }, (_, n) => ({ ...candidate(`a_tail_${n}`), market: { ...candidate().market!, return_percent: 1 } }));
  const previous = [{ beat_id: strong.beat_id, input_hash: "previous-observation", attempted_at: at(-120000), attempt_status: "succeeded", expires_at: at(100000) }];
  const batch = selectAttentionBatch([...tail, strong], previous, now, 8);
  assert.ok(batch.includes(strong), "new strong observations must not wait for the whole unassessed long tail");
  assert.equal(batch.filter(c => tail.includes(c)).length, 7, "rotation still advances other assets");
});

type Saved = { beat_id: string; input_hash: string; attempted_at: string; attempt_status: string; expires_at: string | null; record?: unknown };
function fakeStorage() {
  let status = "idle", lease = false, budget = true, last: string | null = null, coverage = {};
  const rows = new Map<string, Saved>(), statements: string[] = [];
  const sql = { async unsafe(query: string, params: any[] = []): Promise<unknown[]> {
    statements.push(query);
    if (query.startsWith("update public.attention_assessment_state\n")) { if (lease) return []; lease = true; status = "running"; return [{ singleton: true }]; }
    if (query.startsWith("select singleton")) return lease ? [{ singleton: true }] : [];
    if (query.startsWith("select beat_id,input_hash")) return [...rows.values()].filter(r => params[0].includes(r.beat_id)).map(({ record: _record, ...metadata }) => metadata);
    if (query.startsWith("select beat_id,record")) return [...rows.values()].filter(r => params[0].includes(r.beat_id)).map(r => ({ beat_id: r.beat_id, record: r.record }));
    if (query.startsWith("update public.event_flow_budget")) return budget ? [{ day: "2026-12-03" }] : [];
    if (query.startsWith("insert into public.attention_assessments")) {
      const [beat_id, , input_hash, time] = params; rows.set(beat_id, { ...rows.get(beat_id), beat_id, input_hash, attempted_at: new Date(time * 1000).toISOString(), attempt_status: "running", expires_at: null }); return [];
    }
    if (query.startsWith("update public.attention_assessments set attempt_status=$3")) {
      const [id, , attempt_status, , expires_at, , record] = params; Object.assign(rows.get(id)!, { attempt_status, expires_at, record }); return [];
    }
    if (query.startsWith("update public.attention_assessments set attempt_status='failed'")) { for (const id of params[0]) rows.get(id)!.attempt_status = "failed"; return []; }
    if (query.startsWith("update public.attention_assessment_state set status")) { status = params[1]; if (params[2]) coverage = params[2]; if (params[3]) last = new Date(params[4] * 1000).toISOString(); lease = false; return []; }
    if (query.startsWith("select status,last_success_at")) return [{ status, last_success_at: last, coverage }];
    if (query.startsWith("select record")) return [...rows.values()].filter(r => r.record && Date.parse(r.expires_at!) > params[0] * 1000).map(r => ({ record: r.record }));
    return [];
  }, async begin(fn: (tx: unknown) => Promise<unknown>) { return fn(sql); } };
  return { sql: sql as unknown as Sql, rows, statements, setBudget: (v: boolean) => { budget = v; }, setLease: (v: boolean) => { lease = v; } };
}
function configure() { process.env.EVENT_SCORING_ENABLED = "true"; process.env.TYPESAFE_API_KEY = "test-never-sent"; delete process.env.ATTENTION_SCORING_ENABLED; }

test("worker persists one combined paid assessment and feed expires without any inference on read", async () => {
  const saved = { ...process.env }; configure();
  const storage = fakeStorage(); let calls = 0;
  const rows = [candidate()];
  try {
    const deps = { sql: storage.sql, now: () => now, sources: async () => ({ candidates: rows, coverage: { market_assets: 1, news_assets: 0, truncated: false, notes: [] } }),
      evaluate: async () => { calls++; return result(rows); } };
    assert.equal((await runAttentionAssessments(deps)).evaluated, 1);
    assert.equal(calls, 1);
    const feed = await readAttentionAssessments({}, { sql: storage.sql, now });
    assert.equal(feed.status, "ready"); assert.equal(feed.ranking.length, 1); assert.ok(AttentionAssessmentFeedResponseSchema.safeParse(feed).success);
    assert.equal(feed.ranking[0]!.finding, "unexplained_move");
    assert.equal((await runAttentionAssessments(deps)).evaluated, 0); assert.equal(calls, 1);
    const before = storage.statements.length;
    await readAttentionAssessments({}, { sql: storage.sql, now });
    assert.ok(storage.statements.slice(before).every(q => q.startsWith("select")), "public read performs only SELECT");
    const expired = await readAttentionAssessments({}, { sql: storage.sql, now: now + 600000 });
    assert.equal(expired.ranking.length, 0); assert.equal(calls, 1);
  } finally { process.env = saved; }
});

test("lease, shared budget and emergency stop all prevent provider spending", async () => {
  const saved = { ...process.env }; configure(); const storage = fakeStorage(); let calls = 0;
  const deps = { sql: storage.sql, now: () => now, sources: async () => ({ candidates: [candidate()], coverage: { market_assets: 1, news_assets: 0, truncated: false, notes: [] } }),
    evaluate: async () => { calls++; return result([candidate()]); } };
  try {
    storage.setLease(true); assert.equal((await runAttentionAssessments(deps)).status, "leased");
    storage.setLease(false); storage.setBudget(false); assert.equal((await runAttentionAssessments(deps)).status, "budget_exhausted");
    process.env.ATTENTION_SCORING_ENABLED = "false"; assert.equal((await runAttentionAssessments(deps)).status, "disabled");
    assert.equal(calls, 0);
  } finally { process.env = saved; }
});

test("ambiguous provider failure is not automatically retried on next tick", async () => {
  const saved = { ...process.env }; configure(); const storage = fakeStorage(); let calls = 0;
  const deps = { sql: storage.sql, now: () => now, sources: async () => ({ candidates: [candidate()], coverage: { market_assets: 1, news_assets: 0, truncated: false, notes: [] } }),
    evaluate: async (): Promise<TypeSafeResult> => { calls++; throw new Error("ambiguous timeout"); } };
  try {
    assert.equal((await runAttentionAssessments(deps)).status, "failed");
    assert.equal((await runAttentionAssessments(deps)).evaluated, 0); assert.equal(calls, 1);
    const feed = await readAttentionAssessments({}, { sql: storage.sql, now });
    assert.equal(feed.status, "partial", "a terminal failed candidate cannot turn into an all-clear on the next scan");
    assert.equal(feed.coverage.truncated, true);
  } finally { process.env = saved; }
});


test("one priority slot per lane leaves room for waiting findings from both classes", () => {
  const leaders = ["BTC", "ETH", "SOL", "XRP"].map((id, i) => ({ ...candidate(id), market: { ...candidate().market!, return_percent: 10 - i } }));
  const waiting: AttentionCandidate[] = Array.from({ length: 20 }, (_, i) => ({ ...candidate(`waiting_${i}`), asset: i % 2 ? "equity" as const : "crypto" as const, market: { ...candidate().market!, return_percent: .1 } }));
  const previous = leaders.map(c => ({ beat_id: c.beat_id, input_hash: "earlier", attempted_at: at(-120000), attempt_status: "succeeded", expires_at: at(100000) }));
  const batch = selectAttentionBatch([...leaders, ...waiting], previous, now, 8);
  assert.equal(batch.length, 8);
  assert.ok(batch.filter(c => waiting.includes(c)).length >= 6);
  assert.ok(batch.some(c => c.asset === "equity"));
  assert.ok(batch.some(c => c.asset === "crypto"));
});


test("worker preserves discovery age through a paid reassessment and public/MCP feed ranks without inference", async () => {
  const saved = { ...process.env }; configure(); const storage = fakeStorage();
  let tick = now, current = candidate(), calls = 0;
  try {
    const deps = { sql: storage.sql, now: () => tick,
      sources: async () => ({ candidates: [current], coverage: { market_assets: 1, news_assets: 0, truncated: false, notes: [] } }),
      evaluate: async () => { calls++; return result([candidate()]); } };
    await runAttentionAssessments(deps);
    const first = (storage.rows.get(current.beat_id)!.record as any).discovery.changed_at;
    tick += 180000;
    current = { ...current, market: { ...current.market!, observed_at: new Date(tick - 1000).toISOString(), known_at: new Date(tick).toISOString(), window_end: new Date(tick - 1000).toISOString(), expires_at: new Date(tick + 299000).toISOString(), return_percent: 2.1 } };
    await runAttentionAssessments(deps);
    const feed = await readAttentionAssessments({}, { sql: storage.sql, now: tick });
    assert.equal(calls, 2);
    assert.equal(feed.ranking[0]!.discovery!.changed_at, first);
    assert.ok(feed.ranking[0]!.discovery_priority! < feed.ranking[0]!.attention_score);
    assert.equal(AttentionAssessmentFeedResponseSchema.safeParse(feed).success, true);
  } finally { process.env = saved; }
});


test("the news priority slot favors fresh strong evidence over a higher but hours-old semantic score", () => {
  const old = candidate("old_news", false), fresh = candidate("fresh_news", false);
  old.news = [{ ...old.news[0]!, identity: .99, relevance: .99, novelty: .99, materiality: .99, published_at: at(-8 * 3600000), known_at: at(-8 * 3600000 + 1000) }];
  fresh.news = [{ ...fresh.news[0]!, identity: .9, relevance: .9, novelty: .8, materiality: .8, published_at: at(-60000), known_at: at(-59000) }];
  const previous = [old, fresh].map(c => ({ beat_id: c.beat_id, input_hash: "earlier", attempted_at: at(-10 * 60000), attempt_status: "succeeded", expires_at: at(100000) }));
  assert.equal(selectAttentionBatch([old, fresh], previous, now, 2)[0]!.beat_id, fresh.beat_id);
});


test("canonical reads improve legacy prose for app and agents without new inference or altered provenance", async () => {
  const storage = fakeStorage();
  const original = composeAttentionAssessment(candidate(), result([candidate()]), 0, at(0))!;
  const legacy = { ...original, what_changed: "Old generic boilerplate", why_now: "Old generic reason" };
  delete legacy.lead_report_id;
  storage.rows.set(original.beat_id, { record: legacy, expires_at: original.expires_at } as any);
  const feed = await readAttentionAssessments({}, { sql: storage.sql, now });
  const a = feed.ranking[0]!;
  assert.ok(a); assert.notEqual(a.what_changed, legacy.what_changed);
  for (const key of ["id", "attention_score", "input_hash", "evaluated_at", "expires_at", "market", "news", "jev", "invalidation"] as const)
    assert.deepEqual(a[key], original[key], key);
  assert.equal(storage.rows.get(original.beat_id)!.record, legacy, "presentation does not rewrite the saved record");
  assert.ok(storage.statements.every(q => q.startsWith("select")));
});


test("flat and tiny own moves cannot become broad crypto watches through Bitcoin divergence", () => {
  const rows = [
    { id: "bitcoin", symbol: "BTC", name: "Bitcoin", observed_at: at(-1000), change_1h: .0132, change_24h: .03 },
    { id: "cap-usd", symbol: "RENAMED", name: "Provider renamed", observed_at: at(-1000), change_1h: 0, change_24h: 0 },
    { id: "ethereum", symbol: "ETH", name: "Ethereum", observed_at: at(-1000), change_1h: .0024, change_24h: -.01 },
  ];
  const observations = [...cryptoAttentionObservations(rows, "https://www.coingecko.com", now).values()];
  const cap = observations.find(r => r.return_percent === 0)!;
  assert.equal(cap.relative_return_percent, null); assert.equal(cap.unusual, false);
  const eth = observations.find(r => r.return_percent === .24)!;
  assert.equal(eth.unusual, false); assert.equal(eth.context_24h_return_percent, -1);
  const moving = [...cryptoAttentionObservations([rows[0]!, { ...rows[2]!, change_1h: -.006 }], "https://www.coingecko.com", now).values()].find(r => r.return_percent === -.6)!;
  assert.equal(moving.unusual, true, "meaningful own movement plus benchmark divergence still qualifies");
});


test("news discovery persists independently when the paid asset batch has no budget", async () => {
  const saved = { ...process.env }; configure();
  const storage = fakeStorage(); storage.setBudget(false); let paid = 0;
  const bitcoin = { ...candidate(), beat_id: "b_06c91290de1c", ticker: "BTC", label: "Bitcoin", asset: "crypto" as const, market: null,
    news: [{ report_id: "treasury", title: "Company sells Bitcoin treasury to repay debt", source: "Bitcoin News", url: "https://example.com/treasury",
      published_at: at(-3600000), known_at: at(-3500000), identity: .94, relevance: .83, novelty: .82, materiality: .62, cluster_reports: 1,
      model: "jev-1.14.0", request_hash: "original-request", scored_at: at(-3000000) }] };
  try {
    const result = await runAttentionAssessments({ sql: storage.sql, now: () => now, sources: async () => ({ candidates: [bitcoin], coverage: { market_assets: 0, news_assets: 1, truncated: false, notes: [] } }), evaluate: async () => { paid++; throw Error("must not call"); } });
    assert.equal(result.status, "budget_exhausted"); assert.equal(paid, 0);
    const feed = await readAttentionAssessments({ asset: "crypto" }, { sql: storage.sql, now });
    AttentionAssessmentFeedResponseSchema.parse(feed);
    assert.equal(feed.news_discoveries?.[0]?.report.report_id, "treasury");
    assert.equal(feed.ranking.length, 0); assert.equal(feed.status, "partial");
    const nearExpiry = await readAttentionAssessments({ asset: "crypto" }, { sql: storage.sql, now: now + 23*3600000 - 1000 });
    assert.equal(nearExpiry.valid_until, at(23*3600000), "response validity cannot outlive news expiry");
    assert.equal(storage.statements.filter(q => q.startsWith("select status,last_success_at")).length, 2);
    assert.equal((await readAttentionAssessments({ asset: "equity" }, { sql: storage.sql, now })).news_discoveries?.length, 0);
    assert.equal((await readAttentionAssessments({ asset: "crypto" }, { sql: storage.sql, now: now + 24*3600000 })).news_discoveries?.length, 0);
  } finally { process.env = saved; }
});
