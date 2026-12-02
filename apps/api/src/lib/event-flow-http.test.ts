import assert from "node:assert/strict";
import { test } from "node:test";
import { EventFlowResponseSchema } from "@rarebird/contracts";
import app from "../index.js";

test("event HTTP reads validate cursors and identities without offering an inference POST", async () => {
  for (const query of ["before=2026-01-01", "before=0", "before=9223372036854775808", "limit=51", "beat_id=AAPL", "unknown=1"]) {
    const response = await app.request(`/v2/events?${query}`);
    assert.equal(response.status, 400, query);
    assert.equal(response.headers.get("cache-control"), "no-store");
    assert.equal((await response.json() as { error: { code: string } }).error.code, "invalid_request");
  }
  assert.equal((await app.request("/v2/events?beat_id=b_000000000000")).status, 404);
  assert.equal((await app.request("/v2/events", { method: "POST", headers: { "content-type": "application/json" }, body: "{}" })).status, 404);
});

test("missing event storage returns a typed unavailable read, never illustrative scores", async () => {
  const previous = process.env.DATABASE_URL;
  process.env.DATABASE_URL = "";
  try {
    const response = await app.request("/v2/events");
    assert.equal(response.status, 503);
    assert.equal(response.headers.get("cache-control"), "no-store");
    const data = EventFlowResponseSchema.parse(await response.json());
    assert.equal(data.status, "unavailable");
    assert.deepEqual(data.events, []);
    assert.equal(data.processing.reason, "event_storage_unavailable");
  } finally {
    if (previous === undefined) delete process.env.DATABASE_URL;
    else process.env.DATABASE_URL = previous;
  }
});
