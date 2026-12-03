import assert from "node:assert/strict";
import { test } from "node:test";
import type { Sql } from "./client.js";
import { ensureFastCollectionSchema, FAST_COLLECTION_SCHEMA } from "./collection.js";

function fakeSql(run: (query: string) => Promise<unknown>): Sql {
  return { unsafe: run } as unknown as Sql;
}

test("fast collection schema initialization is shared by concurrent callers and cached per pooled handle", async () => {
  let calls = 0, release!: () => void;
  const pending = new Promise<void>(resolve => { release = resolve; });
  const sql = fakeSql(async query => {
    assert.equal(query, FAST_COLLECTION_SCHEMA);
    calls++;
    await pending;
    return [];
  });
  const initializers = Array.from({ length: 8 }, () => ensureFastCollectionSchema(sql));
  assert.equal(calls, 1, "concurrent starts/claims share an in-flight initialization");
  release();
  await Promise.all(initializers);
  await ensureFastCollectionSchema(sql);
  assert.equal(calls, 1, "subsequent minute ticks do not repeat DDL");
  const replacement = fakeSql(async query => { assert.equal(query, FAST_COLLECTION_SCHEMA); calls++; return []; });
  await ensureFastCollectionSchema(replacement);
  assert.equal(calls, 2, "a replacement pooled handle initializes independently");
});

test("failed fast collection schema initialization is shared and retried rather than cached as ready", async () => {
  let calls = 0;
  const failure = new Error("schema temporarily unavailable");
  const sql = fakeSql(async query => {
    assert.equal(query, FAST_COLLECTION_SCHEMA);
    if (++calls === 1) throw failure;
    return [];
  });
  const attempts = await Promise.allSettled(Array.from({ length: 4 }, () => ensureFastCollectionSchema(sql)));
  assert.equal(calls, 1);
  assert.ok(attempts.every(attempt => attempt.status === "rejected" && attempt.reason === failure));
  await ensureFastCollectionSchema(sql);
  await ensureFastCollectionSchema(sql);
  assert.equal(calls, 2, "one successful retry establishes readiness");
});
