import assert from "node:assert/strict";
import { test } from "node:test";
import { SEED_BEATS, evidenceIdentitySupported, usefulAttentionEvidence, type AttentionCandidate } from "@rarebird/contracts";
import { newsDiscoveries, currentNewsDiscoveries } from "./attention-news-discovery.js";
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
