import assert from "node:assert/strict";
import { test } from "node:test";
import { SEED_BEATS, evidenceIdentitySupported, usefulAttentionEvidence, type AttentionCandidate } from "@rarebird/contracts";
import { emptyMemory } from "./memory.js";
import { newsDiscoveries, newsDiscoveryPage, currentNewsDiscoveries } from "./attention-news-discovery.js";
const now = Date.parse("2026-12-09T08:00:00Z"), iso = (delta: number) => new Date(now + delta).toISOString();
const bitcoin = SEED_BEATS.find(a => a.ticker === "BTC" && a.asset === "crypto")!;
const dash = SEED_BEATS.find(a => a.ticker === "DASH" && a.asset === "crypto")!;
const candidate = (): AttentionCandidate => ({ ...bitcoin, asset: "crypto", market: null, news_coverage: "bounded", news: [{
  report_id: "treasury", title: "Company sells Bitcoin treasury to repay debt", source: "Bitcoin News", url: "https://example.com/treasury",
  published_at: iso(-3600_000), known_at: iso(-3500_000), identity: .94, relevance: .83, novelty: .82, materiality: .62,
  cluster_reports: 2, model: "jev-1.14.0", request_hash: "original-request", scored_at: iso(-3000_000),
}] });

test("cross-market ticker collision needs explicit entity evidence even when saved scores are high", () => {
  assert.ok(dash);
  assert.equal(evidenceIdentitySupported(dash.beat_id, "New Analyst Forecast: $DASH Given $185 Price Target"), false);
  assert.equal(evidenceIdentitySupported(dash.beat_id, "DoorDash shares surge after earnings"), false);
  assert.equal(evidenceIdentitySupported(dash.beat_id, "Dash Platform adds post-quantum keys"), true);
  assert.equal(usefulAttentionEvidence(dash.beat_id, { title: "$DASH Given $185 Price Target", identity: .91, relevance: .73, materiality: .64 }), false);
});

test("news discovery does not require market data or a second asset assessment and preserves original provenance", () => {
  const c = candidate(), rows = newsDiscoveries([c], now);
  assert.equal(rows.length, 1);
  assert.equal(rows[0]!.report.report_id, "treasury");
  assert.equal(rows[0]!.report.identity, .94);
  assert.equal(rows[0]!.report.model, "jev-1.14.0");
  assert.equal(rows[0]!.report.request_hash, "original-request");
  assert.equal(rows[0]!.known_at, iso(-3500_000));
  assert.equal(rows[0]!.expires_at, iso(11 * 3600_000));
  assert.equal(currentNewsDiscoveries(rows, now, "equity").length, 0);
  assert.equal(currentNewsDiscoveries(rows, now, "crypto", bitcoin.beat_id).length, 1);
  assert.equal(currentNewsDiscoveries(rows, now + 11 * 3600_000).length, 0);
});

test("discovery withholds routine forecasts, low identity/materiality/novelty, unknown provenance and invalid clocks", () => {
  for (const change of [{ title: "Bitcoin price prediction: $200k next" }, { identity: .89 }, { relevance: .64 }, { materiality: .39 }, { novelty: .49 },
    { model: undefined }, { request_hash: undefined }, { scored_at: iso(1) }, { published_at: iso(1) }, { published_at: iso(-24 * 3600_000) },
    { known_at: iso(1) }, { url: "javascript:alert(1)" }]) {
    const c = candidate(); Object.assign(c.news[0]!, change);
    assert.equal(newsDiscoveries([c], now).length, 0, JSON.stringify(change));
  }
});

test("one discovery per exact asset avoids duplicates and the snapshot is bounded per class", () => {
  const c = candidate(); c.news.push({ ...c.news[0]!, report_id: "copy" });
  assert.equal(newsDiscoveries([c], now).length, 1);
  const coins = SEED_BEATS.filter(a => a.asset === "crypto").slice(0, 30).map(a => ({ ...c, ...a, asset: "crypto" as const }));
  assert.ok(newsDiscoveries(coins, now).length <= 10);
});

test("changes to issuance and earnings are not price recaps, even when reported as a percentage", () => {
  const c = candidate();
  for (const [title, expected] of [
    ["Bitcoin issuance down 10% under newly approved plan", true],
    ["Bitcoin miner earnings up 5% and raises Q4 guidance", true],
    ["Bitcoin up 5% after new issuance proposal", false],
    ["Bitcoin miner earnings up 5%, stock jumps 8%", false],
  ] as const) {
    Object.assign(c.news[0]!, { title, published_at: iso(-300_000), known_at: iso(-220_000), scored_at: iso(-200_000) });
    assert.equal(!!newsDiscoveries([c], now)[0]?.development, expected, title);
  }
});

test("an actionable new fact leads a high-scoring recap until its original one-hour window ends", () => {
  const c = candidate(), base = c.news[0]!;
  c.news = [
    { ...base, title: "Bitcoin jumps 8% as crypto prices rally", novelty: .99, materiality: .99,
      published_at: iso(-120_000), known_at: iso(-60_000), scored_at: iso(-30_000) },
    { ...base, report_id: "filing", title: "Bitcoin ETF filing enters SEC review",
      published_at: iso(-600_000), known_at: iso(-590_000), scored_at: iso(-500_000) },
  ];
  const fresh = newsDiscoveries([c], now)[0]!;
  assert.equal(fresh.report.report_id, "filing");
  assert.equal(fresh.development?.phase, "developing");
  assert.match(fresh.development!.next_check, /filing/i);
  assert.equal(fresh.development?.valid_until, iso(3000_000));
  assert.equal(newsDiscoveries([c], now + 3000_000)[0]!.development, undefined);
  for (const patch of [{ novelty: .69 }, { materiality: .54 }, { title: "Bitcoin weekly recap" }, { known_at: null }]) {
    const [normal] = newsDiscoveries([{ ...c, news: [{ ...c.news[1]!, ...patch }] }], now);
    assert.ok(normal, "ordinary coverage is retained");
    assert.equal(normal.development, undefined);
  }
});

test("prior price excursions survive a reversal, and a distinct same-event follow-up needs a saved comparison", () => {
  const c = candidate(), lead = { ...c.news[0]!, report_id: "lead", title: "Bitcoin treasury sale terms disclosed",
    published_at: iso(-900_000), known_at: iso(-850_000), scored_at: iso(-800_000) };
  c.news.unshift(lead);
  const memory = emptyMemory();
  const read = () => newsDiscoveries([c], now, memory)[0]!.development;
  assert.equal(read()?.phase, "developing");
  memory.comparisons.push({ left: "treasury", right: "lead", same_event: .94, duplicate: .12,
    request_hash: "test", model: "test", scored_at: iso(-300_000) });
  assert.equal(read()?.phase, "follow_up");
  assert.equal(read()?.prior_report_id, "treasury");
  memory.samples[c.beat_id] = [[now - 1000_000, 100], [now - 600_000, 104], [now - 5_000, 100]];
  assert.equal(read()?.phase, "moving");
  memory.samples[c.beat_id] = [];
  memory.comparisons[0]!.duplicate = .96;
  assert.equal(read(), undefined);
});

test("a previous unusual return cannot classify new reporting as already moving", () => {
  const c = candidate();
  Object.assign(c.news[0]!, { published_at: iso(-600_000), known_at: iso(-590_000), scored_at: iso(-550_000) });
  const phase = (start: number, end: number) => {
    c.market = { unusual: true, window_start: iso(start), window_end: iso(end) } as NonNullable<AttentionCandidate["market"]>;
    return newsDiscoveries([c], now)[0]!.development?.phase;
  };
  assert.equal(phase(-1400_000, -800_000), "developing");
  assert.equal(phase(-1100_000, -500_000), "developing");
  assert.equal(phase(-600_000, 0), "moving");
});

test("discovery truncation reflects overflow of unique eligible assets in the requested class", () => {
  const coins = SEED_BEATS.filter(a => a.asset === "crypto" && evidenceIdentitySupported(a.beat_id, candidate().news[0]!.title)).slice(0, 11)
    .map(a => ({ ...candidate(), ...a, asset: "crypto" as const }));
  const limited = newsDiscoveryPage(coins, now);
  assert.equal(limited.truncated, true);
  assert.equal(limited.rows.length, 10);
  const page = newsDiscoveryPage([...coins.slice(0, 10), coins[0]!], now);
  assert.equal(page.truncated, false);
  assert.equal(new Set(page.rows.map(r => r.beat_id)).size, 10);
});

test("fresh developments can use empty slots but cannot crowd out the other asset class", () => {
  const recent = { ...candidate().news[0]!, published_at: iso(-500_000), known_at: iso(-400_000), scored_at: iso(-300_000) };
  const rows = (asset: "crypto" | "equity", n: number) => SEED_BEATS
    .filter(a => (a.asset ?? "equity") === asset && evidenceIdentitySupported(a.beat_id, recent.title)).slice(0, n)
    .map(a => ({ ...candidate(), ...a, asset, news: [{ ...recent, report_id: a.beat_id }] }));
  const crypto = rows("crypto", 15);
  const page = newsDiscoveryPage([...crypto, ...rows("equity", 5)], now);
  assert.equal(page.rows.length, 20);
  assert.equal(page.truncated, false);
  const busy = newsDiscoveryPage([...crypto, ...rows("equity", 15)], now);
  assert.equal(busy.rows.length, 20);
  assert.equal(busy.eligible, 30);
  assert.equal(busy.rows.filter(r => r.asset === "equity").length, 10);
  assert.equal(busy.truncated, true);
});
