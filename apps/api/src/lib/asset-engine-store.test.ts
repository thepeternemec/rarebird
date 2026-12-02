import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { db, closeDb } from "@rarebird/db";
import { AssetEngineRequestSchema, SEED_BEATS } from "@rarebird/contracts";
import { readAssetFeed } from "./asset-engine-data.js";
import { reserveAssetEvaluation } from "./asset-engine.js";
import { NewsError } from "./news.js";

const connection = process.env.RAREBIRD_INTELLIGENCE_TEST_DATABASE_URL;
if (connection) {
  const url = new URL(connection);
  if (!["localhost", "127.0.0.1"].includes(url.hostname) || url.pathname !== "/rarebird_intelligence_test")
    throw new Error("Asset-engine integration tests require the dedicated localhost test database.");
}
test("raw asset feed pagination preserves ambiguous titles, isolates assets and enforces the time window", { skip: !connection }, async () => {
  process.env.DATABASE_URL = connection!;
  const sql = db();
  try {
    await sql.unsafe(readFileSync(new URL("../../../../db/schema.sql", import.meta.url), "utf8"));
    const apple = SEED_BEATS.find(item => item.ticker === "AAPL" && item.asset !== "crypto")!;
    const bitcoin = SEED_BEATS.find(item => item.ticker === "BTC" && item.asset === "crypto")!;
    await sql`delete from news_articles where beat_id in (${apple.beat_id}, ${bitcoin.beat_id})`;
    for (const [beat, title, offset] of [[apple, "Cupertino's iPhone maker launches a product", -60], [apple, "Apple orchard expands its fruit harvest", -30],
      [bitcoin, "Bitcoin network update", -20], [apple, "Apple stale fixture", -108000], [apple, "Apple future fixture", 7200]] as const) {
      const id = randomUUID();
      await sql`insert into news_articles(beat_id,provider_uri,title,excerpt,url,source,published_at)
        values(${beat.beat_id},${id},${title},'',${"https://example.com/" + id},'Fixture Wire',now() + ${offset}::integer * interval '1 second')`;
    }
    await sql`insert into news_ingestion_status(beat_id,last_success_at,last_checked_at) values(${apple.beat_id},now(),now())
      on conflict(beat_id) do update set last_success_at=now()`;
    const now = Date.now();
    const first = await readAssetFeed(apple, AssetEngineRequestSchema.parse({ beat_id: apple.beat_id, limit: 1 }), now);
    assert.equal(first.headlines[0]!.title, "Apple orchard expands its fruit harvest");
    assert.equal(first.has_more, true);
    const second = await readAssetFeed(apple, AssetEngineRequestSchema.parse({ beat_id: apple.beat_id, limit: 1, before_id: first.headlines[0]!.id }), now);
    assert.equal(second.headlines[0]!.title, "Cupertino's iPhone maker launches a product");
    assert.equal(second.has_more, false);
    assert.ok(second.last_success_at);
  } finally { await closeDb(); delete process.env.DATABASE_URL; }
});

test("paid evaluation allowance serializes concurrent requests and never stores raw addresses", { skip: !connection }, async () => {
  process.env.DATABASE_URL = connection!;
  try {
    const sql = db();
    await sql.unsafe(readFileSync(new URL("../../../../db/schema.sql", import.meta.url), "utf8"));
    const address = "fixture-address-" + randomUUID();
    const results = await Promise.allSettled(Array.from({ length: 4 }, () => reserveAssetEvaluation(address)));
    assert.equal(results.filter(result => result.status === "fulfilled").length, 3);
    const refused = results.find(result => result.status === "rejected") as PromiseRejectedResult;
    assert.ok(refused.reason instanceof NewsError && refused.reason.status === 429);
    const rows = await sql`select bucket from api_usage where bucket like 'typesafe:%'`;
    assert.ok(rows.every(row => !String(row.bucket).includes(address)));
  } finally { await closeDb(); delete process.env.DATABASE_URL; }
});
