import { test } from "node:test";
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { get, put, del } from "@vercel/blob";
import { MemoryRepository, VercelObjectStore } from "./blob-memory.js";
import { emptyMemory, iso } from "./memory.js";

test("private Blob reads request original bytes so conditional lease, receipt and publication writes use strong tags", async () => {
  const files = new Map<string, { text: string; etag: string }>();
  const sdk = {
    get: (async (path, options) => {
      assert.equal(options.useCache, false);
      const row = files.get(path); if (!row) return null;
      const identity = options.headers?.["Accept-Encoding"] === "identity";
      return { statusCode: 200, stream: new Response(row.text).body, blob: { size: Buffer.byteLength(row.text), etag: identity ? row.etag : `W/${row.etag}` } };
    }) as typeof get,
    put: (async (path, body, options) => {
      const previous = files.get(path);
      if (previous) assert.equal(options?.ifMatch, previous.etag, "weak or stale tags cannot overwrite stored state");
      else assert.equal(options?.allowOverwrite, false);
      const text = String(body), etag = '"' + createHash("md5").update(text).digest("hex") + '"';
      files.set(path, { text, etag }); return { etag };
    }) as typeof put,
    del: (async path => { files.delete(String(path)); }) as typeof del,
  };
  const now = Date.parse("2026-12-12T12:00:00Z"), repo = new MemoryRepository(new VercelObjectStore(sdk), () => now);
  const lease = await repo.acquire(); assert.ok(lease);
  await lease.reserve("request", "attempt", 6, 100, 10, ["job"]);
  await lease.complete("attempt", "succeeded");
  const memory = emptyMemory(); memory.generated_at = iso(now);
  await lease.publish(memory);
  assert.equal((await repo.read()).generated_at, iso(now));
  assert.equal((await repo.control()).value.attempts[0]?.status, "succeeded");
});
test("a mutable Blob read still fails closed if transport returns a weak validator", async () => {
  const getWeak = (async () => ({ statusCode: 200, stream: new Response("{}").body, blob: { size: 2, etag: 'W/"weak"' } })) as unknown as typeof get;
  await assert.rejects(new VercelObjectStore({ get: getWeak, put, del }).read("rarebird/v1/control.json"), /weak_storage_etag/);
});
