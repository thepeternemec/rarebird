import assert from "node:assert/strict";
import { test } from "node:test";
import { readFileSync } from "node:fs";
import { db, closeDb, type Sql } from "@rarebird/db";
import type { AttentionAssessment, AttentionAssessmentFeedResponse } from "@rarebird/contracts";
import { createDiscoveryShare, readSharedDiscovery, SHARE_RETENTION_MS } from "./discovery-shares.js";
import { discoveryShareRoutes } from "./discovery-share-routes.js";

const now = Date.parse("2026-12-08T10:00:00Z"), at = (delta = 0) => new Date(now + delta).toISOString();
const assessment = (): AttentionAssessment => ({ policy: "combined-asset-attention", version: "1", id: "TEST_ONLY_assessment", beat_id: "b_bb964843350e", ticker: "NVDA", label: "TEST ONLY NVIDIA", asset: "equity", attention_score: 72, score_kind: "heuristic_attention_not_probability", what_changed: "TEST ONLY issuer reports new supply agreement.", why_now: "TEST ONLY investigate supply terms.", invalidation: "TEST ONLY terms may not be final.", finding: "news_only", created_at: at(), evaluated_at: at(), expires_at: at(60000), input_hash: "TEST_ONLY_hash", market: null,
 news: [{ report_id: "TEST_ONLY_report", title: "TEST ONLY supply report", source: "TEST ONLY wire", url: "https://example.test/source", published_at: at(-60000), known_at: null, identity: .98, relevance: .9, novelty: .8, materiality: .7, cluster_reports: 1 }], news_coverage: "TEST ONLY partial", jev: { model: "TEST_ONLY_jev", request_hash: "TEST_ONLY_request", request_id: null, scores: { meaningful: .8, current_attention: .7, news_significance: .7, market_support: null, contradiction: null } }, limitations: ["TEST ONLY not a forecast"] });
function memory() {
 const records = new Map<string, { record: string; assessed: string }>(); let writes = 0;
 const sql = { unsafe: async (query: string, args: unknown[]) => {
   if (query.startsWith("insert")) { writes++; if (!records.has(String(args[0]))) records.set(String(args[0]), { record: JSON.stringify(args[2]), assessed: String(args[1]) }); return []; }
   const row = records.get(String(args[0])); return row && Date.parse(row.assessed) / 1000 > Number(args[1]) && Date.parse(row.assessed) / 1000 <= Number(args[2]) ? [{ record: row.record }] : [];
 }} as unknown as Sql;
 return { sql, records, get writes() { return writes; } };
}
const reader = (row: AttentionAssessment) => async () => ({ ranking: [row] } as AttentionAssessmentFeedResponse);
const request = (row: AttentionAssessment) => ({ beat_id: row.beat_id, assessment_id: row.id, evaluated_at: row.evaluated_at });

test("sharing trusts server evidence only; duplicate shares exclude decaying display priority and preserve nulls", async () => {
 const store = memory(), row = assessment(); row.discovery_priority = 80;
 const first = await createDiscoveryShare(request(row), { sql: store.sql, now, read: reader(row) });
 row.discovery_priority = 20;
 const second = await createDiscoveryShare(request(row), { sql: store.sql, now: now + 1000, read: reader(row) });
 assert.equal(first.id, second.id); assert.equal(store.records.size, 1);
 const saved = await readSharedDiscovery(first.id, { sql: store.sql, now: now + 120000 });
 assert.equal(saved!.assessment.what_changed, row.what_changed); assert.equal(saved!.assessment.jev.scores.market_support, null);
 assert.equal(saved!.assessment.discovery_priority, undefined); assert.equal(saved!.assessment.expires_at, row.expires_at);
 assert.equal(saved!.retained_until, at(SHARE_RETENTION_MS));
 assert.equal(await readSharedDiscovery(first.id, { sql: store.sql, now: now + SHARE_RETENTION_MS }), null);
 assert.equal(await readSharedDiscovery("../../fake", { sql: store.sql, now }), null);
 await assert.rejects(createDiscoveryShare({ ...request(row), what_changed: "forged" }, { sql: store.sql, now, read: reader(row) }), /exact saved finding/);
 row.id = "updated";
 await assert.rejects(createDiscoveryShare(request(assessment()), { sql: store.sql, now, read: reader(row) }), /changed or expired/);
 assert.equal(store.writes, 2);
});
test("expired, future and changed-clock selections never create a snapshot", async () => {
 const store = memory();
 for (const change of [(row: AttentionAssessment) => { row.expires_at = at(); }, (row: AttentionAssessment) => { row.evaluated_at = at(1); }, (row: AttentionAssessment) => { row.evaluated_at = at(-1); }]) {
  const row = assessment(); change(row);
  await assert.rejects(createDiscoveryShare(request(assessment()), { sql: store.sql, now, read: reader(row) }), /changed or expired/);
 }
 assert.equal(store.writes, 0);
});
test("share writes reject foreign origin and oversized bodies before storage", async () => {
 for (const origin of [undefined, "https://evil.example"]) {
  const response = await discoveryShareRoutes.request("https://www.rarebird.network/", { method: "POST", headers: origin ? { Origin: origin } : {} });
  assert.equal(response.status, 403);
 }
 const foreignHost = await discoveryShareRoutes.request("http://localhost:3000/", { method: "POST", headers: { Host: "www.rarebird.network", Origin: "https://evil.example", "x-forwarded-host": "evil.example" } }); assert.equal(foreignHost.status, 403);
 const realHost = await discoveryShareRoutes.request("http://localhost:3000/", { method: "POST", headers: { Host: "www.rarebird.network", Origin: "https://www.rarebird.network", "Content-Type": "text/plain" } }); assert.equal(realHost.status, 415);
 const oversized = await discoveryShareRoutes.request("https://www.rarebird.network/", { method: "POST", headers: { Origin: "https://www.rarebird.network", "Content-Type": "application/json" }, body: "x".repeat(1025) });
 assert.equal(oversized.status, 413);
});
const connection = process.env.RAREBIRD_INTELLIGENCE_TEST_DATABASE_URL;
test("Postgres snapshots are idempotent, hidden from browser roles, and bounded by original assessment time", { skip: !connection }, async () => {
 const url = new URL(connection!); assert.ok(["localhost", "127.0.0.1"].includes(url.hostname)); assert.equal(url.pathname, "/rarebird_intelligence_test");
 process.env.DATABASE_URL = connection!;
 try {
  const sql = db();
  await sql.unsafe(readFileSync(new URL("../../../../db/discovery-shares.sql", import.meta.url), "utf8"));
  await sql.unsafe(readFileSync(new URL("../../../../db/private-access.sql", import.meta.url), "utf8"));
  const row = assessment(), result = await createDiscoveryShare(request(row), { sql, now, read: reader(row) });
  await createDiscoveryShare(request(row), { sql, now: now + 1000, read: reader(row) });
  const count = await sql`select count(*)::int n from rarebird_discovery_shares where id=${result.id}`; assert.equal(count[0]!.n, 1);
  assert.equal((await readSharedDiscovery(result.id, { sql, now: now + 120000 }))!.assessment.news[0]!.url, row.news[0]!.url);
  assert.equal(await readSharedDiscovery(result.id, { sql, now: now + SHARE_RETENTION_MS }), null);
  const flags = await sql`select relrowsecurity from pg_class where oid='public.rarebird_discovery_shares'::regclass`; assert.equal(flags[0]!.relrowsecurity, true);
  const grants = await sql`select grantee from information_schema.role_table_grants where table_name='rarebird_discovery_shares' and grantee in ('PUBLIC','anon','authenticated')`; assert.equal(grants.length, 0);
 } finally { await closeDb(); delete process.env.DATABASE_URL; }
});
