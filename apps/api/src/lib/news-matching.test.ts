import assert from "node:assert/strict";
import { test } from "node:test";
import { AttentionAssessmentFeedResponseSchema, SEED_BEATS } from "@rarebird/contracts";
import { MemoryRepository, type ObjectStore } from "./blob-memory.js";
import { emptyMemory, iso, REFRESH_MS, type Quote, type Report } from "./memory.js";
import { attentionFor, feedFor } from "./read-model.js";
import { refreshMemory } from "./refresh.js";
import { snapshotStatus } from "./status.js";

const now = Date.parse("2026-12-18T16:30:00Z");
const apple = SEED_BEATS.find(b => b.ticker === "AAPL" && (b.asset ?? "equity") === "equity")!;
const bitcoin = SEED_BEATS.find(b => b.asset === "crypto" && b.ticker === "BTC")!;
const score = { identity: .98, relevance: .85, novelty: .85, materiality: .74, favorable: .25, adverse: .15,
  model: "fixture", request_hash: "test-hash", scored_at: iso(now), sequence: 1 };
const stock: Report = { id: "apple", candidates: [apple.beat_id], title: "Apple revises earnings guidance",
  url: "https://example.test/guidance", source: "Fixture", published_at: iso(now - 90_000), first_seen_at: iso(now - 30_000),
  scores: { [apple.beat_id]: score } };
const coin: Report = { ...stock, id: "bitcoin", candidates: [bitcoin.beat_id], title: "Bitcoin ETF filing enters review",
  url: "https://example.test/filing", scores: {} };

test("pending crypto matches and page limits do not imply an equity scoring failure", () => {
  const memory = emptyMemory();
  memory.generated_at = iso(now);
  memory.coverage = { ...memory.coverage, notes: [], news_sources: 17, news_requests: 17,
    scoring: "partial", evaluation_failed: false };
  memory.reports = [stock, coin];
  const equity = () => AttentionAssessmentFeedResponseSchema.parse(attentionFor(memory, { asset: "equity" }, now));
  assert.equal(equity().coverage.worker_status, "partial");
  assert.equal(equity().coverage.matching_status, "ready");
  assert.equal(equity().status, "ready");
  assert.equal(feedFor(memory, apple.beat_id, now).status, "ready");
  assert.equal(snapshotStatus(memory, now).status, "partial");
  const mixed = attentionFor(memory, {}, now);
  assert.equal(mixed.status, "partial");
  assert.equal(mixed.coverage.matching_status, "partial");
  assert.equal(mixed.coverage.pending_mappings, 1);
  assert.equal(mixed.coverage.reserved_unscored, 0);

  memory.reports = [stock, { ...coin, scores: { [bitcoin.beat_id]: score } }];
  memory.coverage.scoring = "ready";
  const capped = attentionFor(memory, { limit: 1 }, now);
  assert.equal(capped.coverage.matching_status, "ready");
  assert.equal(capped.coverage.eligible_discoveries, 2);
  assert.equal(capped.news_discoveries?.length, 1);
  assert.equal(capped.status, "partial");
});

test("missing sources, stale data, failed jobs, omitted reports and legacy gaps remain visible", () => {
  const memory = emptyMemory();
  const check = (at = now) => attentionFor(memory, { beat_id: apple.beat_id }, at);
  assert.equal(check().coverage.matching_status, "unavailable");
  memory.generated_at = iso(now);
  memory.reports = [stock];
  memory.coverage = { ...memory.coverage, news_sources: 16, news_requests: 17, scoring: "ready" };
  assert.equal(check().coverage.matching_status, "ready");
  assert.equal(check().status, "partial");
  memory.coverage.news_sources = 17;
  memory.coverage.reports_truncated = true;
  assert.equal(check().status, "partial");
  memory.coverage.reports_truncated = false;
  assert.equal(check(now + 720_000).coverage.matching_status, "stale");
  memory.coverage.scoring = "disabled";
  assert.equal(check().coverage.matching_status, "disabled");
  memory.coverage.scoring = "partial";
  assert.equal(check().coverage.matching_status, "partial");
  memory.coverage.evaluation_failed = true;
  assert.equal(check().coverage.matching_status, "ready");
  assert.equal(check().status, "partial");
});

function repository(clock: () => number) {
  const rows = new Map<string, { text: string; etag: string }>();
  let version = 0;
  const store: ObjectStore = {
    async read(path) { return rows.get(path) ?? null; },
    async write(path, text, expected) {
      assert.equal(rows.get(path)?.etag ?? null, expected);
      const etag = String(++version);
      rows.set(path, { text, etag });
      return etag;
    },
    async remove(path) { rows.delete(path); },
  };
  return new MemoryRepository(store, clock);
}

test("a reserved timeout remains unscored and cannot spend twice", async () => {
  let clock = now, attempts = 0;
  const repo = repository(() => clock);
  const run = () => refreshMemory(repo, { lowUsage: true, scoring: true, callCap: 1, questionCap: 6 }, {
    collect: async () => ({ reports: [coin], quotes: [], notes: [], news_sources: 1 }),
    evaluate: async (input, ledger) => {
      attempts++;
      await ledger.start({ attempt_id: "timeout", scope: "events", request: { input, request_hash: "test", asset_ids: [] } });
      throw new Error("timeout after reservation");
    },
  });
  await run();
  clock += REFRESH_MS;
  await run();
  const memory = await repo.read();
  const crypto = attentionFor(memory, { asset: "crypto" }, clock);
  assert.equal(attempts, 1);
  assert.equal(crypto.coverage.pending_mappings, 1);
  assert.equal(crypto.coverage.reserved_unscored, 1);
  assert.equal(crypto.coverage.matching_status, "partial");
  assert.equal(attentionFor(memory, { asset: "equity" }, clock).coverage.reserved_unscored, 0);
  assert.deepEqual(crypto.news_discoveries, []);
});

test("switching a quote feed or price kind starts a new sample path", async () => {
  let clock = now;
  const repo = repository(() => clock);
  const sample = async (feed: string, kind: Quote["kind"]) => {
    const quote: Quote = { beat_id: apple.beat_id, symbol: apple.ticker, feed, kind, provider: "alpaca", provider_id: null,
      source_url: "https://example.test/quote", price: 100, observed_at: iso(clock), collected_at: iso(clock),
      change_horizon: "prior_close", change_percent: 0, change_1h_percent: null, bid: null, ask: null, market_cap: null, volume_24h: null };
    await refreshMemory(repo, { scoring: false, callCap: 1, questionCap: 1 }, {
      collect: async () => ({ reports: [], quotes: [quote], news_sources: 1, notes: [] }),
    });
    const count = (await repo.read()).samples[apple.beat_id]?.length;
    clock += REFRESH_MS;
    return count;
  };
  assert.equal(await sample("iex", "trade"), 1);
  assert.equal(await sample("iex", "trade"), 2);
  assert.equal(await sample("sip", "trade"), 1);
  assert.equal(await sample("sip", "minute_close"), 1);
});
