import assert from "node:assert/strict";
import test from "node:test";
import { emptyMemory, iso } from "./memory.js";
import { newsWindow } from "./news-window.js";
import { HyperliquidMemorySchema, collectHyperliquid, hyperliquidWorkspaceSnapshot, parseHyperliquidBook, parseHyperliquidCatalog,
  parseHyperliquidContexts, pruneHyperliquid, selectHyperliquidContracts } from "./hyperliquid.js";

const now = Date.parse("2026-12-17T21:30:00Z"), hour = 3600_000, tenMinutes = 10 * 60_000;
const expiry = new Date(now + 12 * hour).toISOString();
const utcMinute = (ms: number) => new Date(ms).toISOString().slice(0, 16).replace(/[-:T]/g, "").slice(0, 8) + "-" + new Date(ms).toISOString().slice(11, 16).replace(":", "");
const recurring = (outcome: number, underlying: string, threshold: string, at = expiry) => ({
  outcome, name: "Recurring", quoteToken: "USDC", sideSpecs: [{ name: "Yes" }, { name: "No" }],
  description: `class:priceBinary|underlying:${underlying}|expiry:${utcMinute(Date.parse(at))}|targetPrice:${threshold}|period:1d`,
});
const meta = (...outcomes: unknown[]) => ({ outcomes, questions: [], deployers: [], feeScale: "1.0" });
const ctxs = (mark: string, overrides: Record<string, unknown> = {}) => [{ universe: [{ name: "BTC", szDecimals: 5, maxLeverage: 40 }] }, [{
  markPx: mark, oraclePx: "44500", funding: "-0.0000037102", openInterest: "10000", dayNtlVlm: "123456789.12", ...overrides,
}]];

type TestLevel = { px: string; sz: string; n?: number };
const exampleBook: { coin: string; time: number; levels: TestLevel[][] } = {
  coin: "#761930", time: now,
  levels: [
    [{ px: "0.452", sz: "100", n: 2 }, { px: "0.450", sz: "50", n: 1 }],
    [{ px: "0.526", sz: "40", n: 1 }, { px: "0.538", sz: "26", n: 1 }, { px: "0.549", sz: "50", n: 4 }],
  ],
};
function parseBook(raw = exampleBook, at = now) {
  return parseHyperliquidBook({ ...structuredClone(raw), time: at }, "#761930", new Date(at).toISOString(), at);
}
function oneContext() {
  const parsed = parseHyperliquidContexts(ctxs("46020"), new Date(now).toISOString())!;
  return parsed.contexts[0]!;
}
function exampleCandidate() {
  const { distance_percent: _distance, ...contract } = parseHyperliquidCatalog(meta(recurring(76193, "BTC", "46000")), now).candidates[0]!;
  return contract;
}

test("standalone binary threshold rules validate side order, stable noncontiguous IDs, encoding and rule hashes", () => {
  const parsed = parseHyperliquidCatalog(meta(recurring(76193, "BTC", "46000")), now);
  assert.equal(parsed.candidates.length, 1);
  const row = parsed.candidates[0]!;
  assert.equal(row.outcome_id, 76193); assert.equal(row.key, "hyperliquid:76193:0"); assert.equal(row.side_index, 0); assert.equal(row.side_label, "Yes");
  assert.equal(row.coin, "#761930"); assert.equal(row.asset_id, 100761930); assert.equal(row.beat_id, "b_06c91290de1c");
  assert.equal(row.rule.settlement_kind, "mark"); assert.equal(row.rule.comparison, "above"); assert.match(row.rule_hash, /^[0-9a-f]{64}$/);
  const changed = parseHyperliquidCatalog(meta({ ...recurring(76193, "BTC", "47000") }), now).candidates[0]!;
  assert.notEqual(changed.rule_hash, row.rule_hash);
  const reordered = parseHyperliquidCatalog(meta({ ...recurring(76193, "BTC", "46000"), sideSpecs: [{ name: "No" }, { name: "Yes" }] }), now);
  assert.equal(reordered.candidates.length, 0);
});

test("questions, fallbacks, labels, quote tokens, unsupported templates and wrong symbols are excluded", () => {
  const grouped = recurring(76194, "BTC", "46000"), fallback = recurring(76195, "BTC", "46000");
  assert.equal(parseHyperliquidCatalog({ outcomes: [grouped, fallback], questions: [{ namedOutcomes: [76194], fallbackOutcome: 76195 }] }, now).candidates.length, 0);
  assert.equal(parseHyperliquidCatalog(meta(recurring(76196, "DOGE", "0.2")), now).candidates.length, 0);
  assert.equal(parseHyperliquidCatalog(meta({ ...recurring(76197, "BTC", "46000"), quoteToken: "USDH" }), now).candidates.length, 0);
  assert.equal(parseHyperliquidCatalog(meta({ ...recurring(76198, "BTC", "46000"), name: "template:priceTouch" }), now).candidates.length, 0);
  assert.equal(parseHyperliquidCatalog({
    outcomes: [{ outcome: 76199, name: "template:binaryPrice", quoteToken: "USDC", venue: "fox",
      description: "perp:BTC|priceDescription:1s VWAP of trades|seconds:90|threshold:46000|time:20261218-0930",
      sideSpecs: [{ name: "template:Yes" }, { name: "template:No" }] }],
    questions: [], deployers: [{ venue: "fox", deployer: "0xABCDEFabcdefABCDEFabcdefABCDEFabcdefABCD" }],
  }, now).candidates[0]?.rule.kind, "template_binary_price");
  assert.equal(parseHyperliquidCatalog(meta({ ...recurring(76200, "BTC", "46000"), description: "class:priceBucket|underlying:BTC|targetPrice:46000|time:20261218-0930" }), now).candidates.length, 0);
});

test("perps are joined by position after full-array length validation and preserve exact symbols", () => {
  const raw = [{ universe: [{ name: "ETH" }, { name: "BTC" }, { name: "SOL" }, { name: "HYPE" }] }, [
    { markPx: "1442", oraclePx: "1443", funding: "0.0001", openInterest: "20", dayNtlVlm: "30" },
    { markPx: "46020", oraclePx: "44500", funding: "-0.0000037102", openInterest: "10000", dayNtlVlm: "123456789.12" },
    { markPx: "55.3", oraclePx: "55.4", funding: "0.000002", openInterest: "500", dayNtlVlm: "100" },
    { markPx: "63.4", oraclePx: "63.5", funding: "0.000006", openInterest: "200", dayNtlVlm: "100" },
  ]];
  const parsed = parseHyperliquidContexts(raw, new Date(now).toISOString())!;
  assert.deepEqual(parsed.contexts.map(row => [row.symbol, row.mark]), [["BTC", "46020"], ["ETH", "1442"], ["SOL", "55.3"], ["HYPE", "63.4"]]);
  assert.equal(parsed.contexts[1]!.timestamp_basis, "receipt"); assert.equal(parsed.contexts[1]!.funding_interval_hours, 1);
  assert.equal(parseHyperliquidContexts([raw[0], (raw[1] as unknown[]).slice(1)], new Date(now).toISOString()), null);
  assert.equal(parseHyperliquidContexts([{ universe: [{ name: "BTC" }, { name: "BTC" }] }, [{ markPx: "1" }, { markPx: "2" }]], new Date(now).toISOString())!.contexts.length, 0);
});

test("the 100-share example is exact: 7.4¢ spread, 40 shares at 52.6¢, and $53.694 before fees", () => {
  const block = HyperliquidMemorySchema.parse({
    version: 1, generated_at: new Date(now).toISOString(), status: "ready", notes: [], stats: { requests: 3, bytes: 1000, duration_ms: 40,
      dropped_rows: 0, catalog_outcomes: 1, eligible_contracts: 1, selected_contracts: 1, books_requested: 1, books_ok: 1 },
    contexts: { [oneContext().beat_id]: oneContext() }, context_series: {}, contracts: { "hyperliquid:76193:0": exampleCandidate() },
    books: { "hyperliquid:76193:0": parseBook()! }, observations: { [exampleCandidate().rule_hash]: [{
      observed_at: new Date(now).toISOString(), received_at: new Date(now).toISOString(), rule_hash: parseHyperliquidCatalog(meta(recurring(76193, "BTC", "46000")), now).candidates[0]!.rule_hash,
      bid: "0.452", ask: "0.526", midpoint: "0.489", mark: "46020", mark_observed_at: new Date(now).toISOString(),
    }] },
  });
  const snapshot = hyperliquidWorkspaceSnapshot(block, now)!;
  const contract = snapshot.contracts[0]!, quote = contract.quote!;
  assert.equal(quote.best_bid_cents, 45.2); assert.equal(quote.best_ask_cents, 52.6); assert.equal(quote.spread_cents, 7.4);
  assert.equal(quote.best_ask_shares, 40); assert.equal(quote.offered_shares, 116);
  assert.equal(quote.fill_estimate.complete, true); assert.equal(quote.fill_estimate.filled_shares, 100);
  assert.equal(quote.fill_estimate.total_cost_usdc, 53.694); assert.equal(quote.fill_estimate.average_price_cents, 53.694);
  assert.equal(quote.thin_book.active, true); assert.equal(quote.thin_book.spread_above_3_cents, true); assert.equal(quote.thin_book.offered_below_100_shares, false);
  assert.equal(contract.book!.asks.length, 3);
  assert.equal(contract.signals.near_threshold.distance_percent, .04347826);
});

test("books reject crossed, missing, malformed, future, stale and nonpositive levels and withhold incomplete fills", () => {
  assert.equal(parseBook({ ...exampleBook, levels: [[{ px: "0.53", sz: "1" }], exampleBook.levels[1]!] }), null);
  assert.equal(parseBook({ ...exampleBook, levels: [exampleBook.levels[0]!, []] }), null);
  assert.equal(parseBook({ ...exampleBook, levels: [[{ px: "NaN", sz: "1" }], exampleBook.levels[1]!] }), null);
  assert.equal(parseBook({ ...exampleBook, levels: [[{ px: "0.45", sz: "0" }], exampleBook.levels[1]!] }), null);
  assert.equal(parseHyperliquidBook({ ...exampleBook, time: now + 1 }, "#761930", new Date(now + 1).toISOString(), now), null);
  assert.equal(parseHyperliquidBook({ ...exampleBook, time: now - 13 * 60_000 }, "#761930", new Date(now).toISOString(), now), null);
  const shallow = parseHyperliquidBook({ ...exampleBook, levels: [exampleBook.levels[0]!, exampleBook.levels[1]!.slice(0, 2)] }, "#761930", new Date(now).toISOString(), now)!;
  assert.equal(shallow.asks.reduce((sum, row) => sum + Number(row.size), 0), 66);
});

test("selection keeps a first sample for its second observation, then ranks one per asset by absolute distance", () => {
  const contextMap = (raw: unknown = ctxs("46020")) => Object.fromEntries(parseHyperliquidContexts(raw, new Date(now).toISOString())!.contexts.map(row => [row.beat_id, row]));
  const catalog = parseHyperliquidCatalog(meta(
    recurring(1, "BTC", "46000"), recurring(2, "BTC", "46001"), recurring(3, "BTC", "45000"),
    recurring(4, "ETH", "1430"), recurring(5, "ETH", "1440"), recurring(6, "SOL", "55.4"),
  ), now).candidates;
  const contextRows = [
    { universe: [{ name: "BTC" }, { name: "ETH" }, { name: "SOL" }] },
    [{ markPx: "46020", oraclePx: "44500", funding: "-0.000003", openInterest: "10000", dayNtlVlm: "100" },
      { markPx: "1442", oraclePx: "1443", funding: "0.0001", openInterest: "20", dayNtlVlm: "30" },
      { markPx: "55.2", oraclePx: "55.4", funding: "0.000002", openInterest: "500", dayNtlVlm: "100" }],
  ];
  const contexts = contextMap(contextRows);
  const ranked = selectHyperliquidContracts(catalog, contexts, undefined, now);
  assert.equal(ranked.length, 2);
  assert.equal(new Set(ranked.map(item => item.beat_id)).size, ranked.length);
  assert.equal(ranked[0]!.underlying_symbol, "BTC");
  // The first pre-selected rule is kept for one more observation even when
  // another contract is nearer. No more than two books can be selected.
  const first = ranked[0]!, previous = HyperliquidMemorySchema.parse({ version: 1, generated_at: new Date(now).toISOString(), status: "partial", notes: [],
    stats: { requests: 3, bytes: 100, duration_ms: 10, dropped_rows: 0, catalog_outcomes: 6, eligible_contracts: 6, selected_contracts: 1, books_requested: 1, books_ok: 1 },
    contexts: {}, context_series: {}, contracts: { [first.key]: (({ distance_percent: _distance, ...row }) => row)(first) }, books: {}, observations: {} });
  const next = selectHyperliquidContracts(catalog, contextMap(contextRows), previous, now);
  assert.equal(next.length, 2); assert.ok(next.some(row => row.key === first.key));
  assert.equal(new Set(next.map(row => row.beat_id)).size, 2);
});

test("collection uses exactly two initial requests and at most two books, records receipt times, and never retries a failure", async () => {
  let clock = now, mark = "46020", calls: Array<Record<string, unknown>> = [], bookCalls = 0;
  const fetcher: typeof fetch = async (_url, init) => {
    const payload = JSON.parse(String(init?.body)) as Record<string, unknown>; calls.push(payload);
    if (payload.type === "outcomeMeta") return Response.json(meta(recurring(76193, "BTC", "46000"), recurring(76194, "BTC", "47000")));
    if (payload.type === "metaAndAssetCtxs") return Response.json(ctxs(mark));
    if (payload.type === "l2Book") {
      assert.equal(payload.coin, "#761930"); bookCalls++;
      return Response.json({ ...exampleBook, time: clock, levels: bookCalls === 1 ? exampleBook.levels : [
        [{ px: "0.451", sz: "100", n: 1 }], [{ px: "0.525", sz: "40", n: 1 }, { px: "0.539", sz: "50", n: 1 }, { px: "0.549", sz: "50", n: 1 }],
      ] });
    }
    throw new Error("unexpected request");
  };
  const first = await collectHyperliquid({ now, dependencies: { fetcher, clock: () => clock } });
  assert.equal(first.status, "ready"); assert.equal(first.stats.requests, 3); assert.equal(first.stats.books_requested, 1); assert.equal(bookCalls, 1);
  assert.equal(calls.length, 3); assert.equal(calls.filter(row => row.type === "outcomeMeta").length, 1);
  assert.ok(Object.values(first.contexts).every(row => row.timestamp_basis === "receipt" && row.observed_at === new Date(now).toISOString()));
  assert.ok(Buffer.byteLength(JSON.stringify(first)) <= 32 * 1024);
  const key = Object.keys(first.contracts)[0]!;
  assert.equal(first.books[key]!.observed_at, new Date(now).toISOString());
  clock += tenMinutes; mark = "46300";
  const second = await collectHyperliquid({ previous: first, now: clock, dependencies: { fetcher, clock: () => clock } });
  assert.equal(second.status, "ready"); assert.equal(second.stats.requests, 3); assert.equal(second.stats.books_requested, 1); assert.equal(bookCalls, 2);
  const snap = hyperliquidWorkspaceSnapshot(second, clock)!; const contract = snap.contracts[0]!;
  const history = snap.perps.find(row => row.ticker === "BTC")?.mark_history;
  assert.deepEqual(history?.map(row => [row.observed_at, row.mark_price]), [[new Date(now).toISOString(), 46020], [new Date(clock).toISOString(), 46300]]);
  assert.ok(history?.every(row => Number.isFinite(row.open_interest)));
  assert.deepEqual(contract.quote_history, [
    { observed_at: new Date(now).toISOString(), midpoint_cents: 48.9, mark_observed_at: new Date(now).toISOString(), mark_price: 46020 },
    { observed_at: new Date(clock).toISOString(), midpoint_cents: 48.8, mark_observed_at: new Date(clock).toISOString(), mark_price: 46300 },
  ]);
  assert.equal(calls.length, 6);
  assert.equal(contract.signals.odds_moved!.change_pp, -.1); assert.equal(contract.signals.odds_moved!.elapsed_seconds, 600);
  assert.ok(Math.abs(contract.signals.underlying_move!.change_percent - .608431) < 1e-6); assert.equal(contract.signals.underlying_move!.aligned, true);
  assert.equal(contract.signals.worth_reviewing.active, false); assert.equal(contract.signals.worth_reviewing.suppressed_by_thin_book, true);
  assert.equal(contract.underlying!.open_interest_change_percent, 0); assert.equal(contract.underlying!.positioning_changed, false);
  // A failed response never gets a retry from this attempt.
  let attempts = 0;
  const failedFetch: typeof fetch = async () => { attempts++; return new Response(JSON.stringify({ error: "TEST ONLY" }), { status: 503 }); };
  const failed = await collectHyperliquid({ now, dependencies: { fetcher: failedFetch, clock: () => clock } });
  assert.equal(attempts, 2); assert.equal(failed.stats.requests, 2); assert.equal(failed.stats.books_requested, 0); assert.equal(failed.status, "partial");
});

test("expiry pruning is enforced at reads, includes contract expiry, and keeps only bounded samples", () => {
  const block = HyperliquidMemorySchema.parse({
    version: 1, generated_at: new Date(now).toISOString(), status: "ready", notes: [], stats: { requests: 3, bytes: 100, duration_ms: 10,
      dropped_rows: 0, catalog_outcomes: 1, eligible_contracts: 1, selected_contracts: 1, books_requested: 1, books_ok: 1 },
    contexts: { [oneContext().beat_id]: oneContext() }, context_series: {}, contracts: { "hyperliquid:76193:0": exampleCandidate() },
    books: { "hyperliquid:76193:0": parseBook()! }, observations: {},
  });
  assert.ok(hyperliquidWorkspaceSnapshot(block, now + 11 * 60_000));
  assert.equal(hyperliquidWorkspaceSnapshot(block, now + 12 * 60_000 + 1)?.contracts.length ?? 0, 0);
  const expired = structuredClone(block); expired.contracts["hyperliquid:76193:0"]!.expiry = new Date(now + 5 * 60_000).toISOString();
  assert.equal(pruneHyperliquid(expired, now + 5 * 60_000)!.contracts["hyperliquid:76193:0"], undefined);
});

test("quote history keeps only distinct synchronized pairs for the current rule and book", () => {
  const contract = exampleCandidate(), context = oneContext(), book = parseBook()!;
  const at = (age: number) => new Date(now - age).toISOString();
  const point = (minutes: number) => ({ rule_hash: contract.rule_hash, observed_at: at(minutes * 60_000),
    received_at: at(minutes * 60_000), mark_observed_at: at(minutes * 60_000), mark: "46020",
    bid: "0.452", ask: "0.526", midpoint: "0.489" });
  const block = HyperliquidMemorySchema.parse({
    version: 1, generated_at: at(0), status: "ready", notes: [], stats: { requests: 3, bytes: 100, duration_ms: 10,
      dropped_rows: 0, catalog_outcomes: 1, eligible_contracts: 1, selected_contracts: 1, books_requested: 1, books_ok: 1 },
    contexts: { [context.beat_id]: context }, contracts: { [contract.key]: contract }, books: { [contract.key]: book },
    observations: { [contract.rule_hash]: [
      point(10), point(10), point(0), { ...point(20), rule_hash: "f".repeat(64) }, { ...point(30), midpoint: "0.99" },
      { ...point(40), mark_observed_at: at(41 * 60_000 + 1) }, { ...point(61), mark_observed_at: at(hour) }, point(62),
    ] },
  });
  const pairs = () => hyperliquidWorkspaceSnapshot(block, now)!.contracts[0]!.quote_history;
  assert.deepEqual(pairs()?.map(p => p.observed_at), [at(61 * 60_000), at(tenMinutes), at(0)]);
  assert.equal(pairs()?.[0]?.mark_observed_at, at(hour));
  block.observations[contract.rule_hash] = [{ ...point(10), mark_observed_at: at(-1) }, point(0)];
  assert.deepEqual(pairs()?.map(p => p.observed_at), [at(0)]);
  block.observations[contract.rule_hash] = [point(10), { ...point(0), mark: "46021" }];
  assert.deepEqual(pairs(), []);
  block.observations[contract.rule_hash] = [point(10), { ...point(0), mark: null }];
  assert.deepEqual(pairs(), []);
  block.observations[contract.rule_hash] = [point(10)];
  assert.deepEqual(pairs(), []);
  block.observations[contract.rule_hash] = [point(0)];
  block.books = {};
  assert.deepEqual(pairs(), []);
});

test("first-hour ranking requires the exact fresh contract and catches odds reversals", async () => {
  const memory = emptyMemory();
  const id = oneContext().beat_id, published = iso(now + tenMinutes / 2);
  let clock = now, mid = 50;
  const fetcher: typeof fetch = async (_url, init) => {
    const { type } = JSON.parse(String(init?.body));
    if (type === "outcomeMeta") return Response.json(meta(recurring(76193, "BTC", "46000")));
    if (type === "metaAndAssetCtxs") return Response.json(ctxs("46020"));
    assert.equal(type, "l2Book");
    return Response.json({ ...exampleBook, time: clock, levels: [
      [{ px: String((mid - 1) / 100), sz: "200", n: 1 }],
      [{ px: String((mid + 1) / 100), sz: "200", n: 1 }],
    ] });
  };
  const collect = async () => {
    memory.hyperliquid = await collectHyperliquid({ previous: memory.hyperliquid, now: clock, dependencies: { fetcher, clock: () => clock } });
  };
  await collect();
  clock += tenMinutes;
  mid = 51;
  await collect();
  const check = () => newsWindow(memory, clock)(id, published);
  assert.equal(check(), "paired");
  assert.equal(newsWindow(memory, clock + tenMinutes, { batchStart: clock + tenMinutes })(id, published),
    "price_only", "a carried-over HIP-4 book cannot certify this batch");
  const poly = { checked_at: clock, catalog_at: now, tracks: [{
    ticker: "BTC" as const, beat_id: id, condition: "0x" + "1".repeat(64), token: "123", strike: 46000, expires: now + hour,
    current: true, samples: [{ at: now, value: 32 }, { at: clock, value: 34 }],
  }] };
  memory.polymarket = poly;
  assert.equal(check(), "moved", "Polymarket overrides a quiet HIP-4 book");
  poly.tracks[0]!.samples[1]!.value = 32;
  assert.equal(check(), "paired", "venues can have very different levels");
  delete memory.polymarket;
  assert.equal(newsWindow(memory, clock)("unrelated", published), "unknown");
  assert.equal(newsWindow(memory, clock)(id, iso(now - 1)), "unknown", "no baseline at publication");
  assert.equal(newsWindow(memory, clock)(id, iso(clock - 1)), "unknown", "too soon to confirm a quiet interval");
  const block = memory.hyperliquid!, first = Object.values(block.observations)[0]![0]!;
  const hash = first.rule_hash;
  const earlier = iso(now - tenMinutes);
  const history = block.observations[hash]!;
  history.unshift({ ...first, observed_at: earlier, received_at: earlier, mark_observed_at: earlier, ask: "0.55", bid: "0.45" });
  assert.equal(check(), "paired", "an old spread before the baseline cannot invalidate the new window");
  history.shift();
  first.rule_hash = "f".repeat(64);
  assert.equal(check(), "price_only");
  first.rule_hash = hash;
  first.mark_observed_at = iso(now + 61_000);
  assert.equal(check(), "price_only");
  first.mark_observed_at = iso(now);
  first.ask = "0.55"; first.bid = "0.45";
  assert.equal(check(), "price_only", "wide historical spread");
  first.ask = "0.51"; first.bid = "0.49";
  const ask = Object.values(block.books)[0]!.asks[0]!;
  ask.size = "1";
  assert.equal(check(), "price_only", "thin current book");
  memory.polymarket = poly;
  assert.equal(check(), "paired", "the Hyperliquid mark supports Polymarket independently of the HIP-4 book");
  delete memory.polymarket;
  ask.size = "200";
  assert.equal(newsWindow(memory, clock + 12 * 60_000)(id, published), "unknown", "stale book and mark");
  clock += tenMinutes; mid = 52;
  await collect();
  assert.equal(check(), "moved");
  clock += tenMinutes; mid = 50;
  await collect();
  assert.equal(check(), "moved", "a reversal is not a quiet market");
  poly.tracks[0]!.samples.push({ at: clock - tenMinutes, value: 32 }, { at: clock, value: 32 });
  poly.checked_at = clock;
  memory.polymarket = poly;
  assert.equal(check(), "moved", "HIP-4 overrides quiet Polymarket odds");
});

test("incomplete or stale price samples do not certify a quiet window", () => {
  const memory = emptyMemory(), id = oneContext().beat_id;
  const check = () => newsWindow(memory, now)(id, iso(now - 5 * 60_000));
  assert.equal(check(), "unknown");
  memory.samples[id] = [[now - 70_000, 100], [now, 100]];
  assert.equal(check(), "unknown");
  memory.samples[id] = [[now - tenMinutes, 100], [now, 100.1]];
  assert.equal(check(), "price_only");
  memory.samples[id] = [[now - tenMinutes, 100], [now, 99.5]];
  assert.equal(check(), "moved");
  memory.samples[id] = [[now - 16 * 60_000, 100], [now, 100]];
  assert.equal(check(), "unknown", "gap longer than a sampling interval plus grace");
});
