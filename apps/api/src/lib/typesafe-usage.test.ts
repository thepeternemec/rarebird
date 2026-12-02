import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { db, closeDb } from "@rarebird/db";
import { createTypeSafeUsageLedger, quoteTypeSafeUsage, readTypeSafeUsage, TYPESAFE_PRICING_CHECKED_AT, TYPESAFE_PRICING_SOURCE } from "./typesafe-usage.js";

const connection = process.env.RAREBIRD_INTELLIGENCE_TEST_DATABASE_URL;
if (connection) {
  const url = new URL(connection);
  if (!["localhost", "127.0.0.1"].includes(url.hostname) || url.pathname !== "/rarebird_intelligence_test")
    throw new Error("TypeSafe usage tests require the dedicated localhost test database.");
}

test("pricing quotes only exact documented model IDs and never guesses from aliases or bad counts", () => {
  const quote = quoteTypeSafeUsage("jev-1.14.0", 1_000_000, 0);
  assert.equal(quote?.estimated_cost_usd, 0.042);
  assert.equal(quote?.input_usd_per_million, 0.042);
  assert.equal(quote?.output_usd_per_million, 0);
  assert.equal(quote?.pricing_source, TYPESAFE_PRICING_SOURCE);
  assert.equal(quote?.pricing_checked_at, TYPESAFE_PRICING_CHECKED_AT);
  assert.equal(quoteTypeSafeUsage("jev-latest", 1000, 0), null);
  assert.equal(quoteTypeSafeUsage("jev-1.14.0", -1, 0), null);
  assert.equal(quoteTypeSafeUsage("jev-1.14.0", 1.5, 0), null);
  assert.equal(quoteTypeSafeUsage("jev-1.14.0", 0, Number.NaN), null);
});

test("read fails closed to an unavailable envelope, never a fabricated zero", async () => {
  const broken = { begin: async () => { throw new Error("storage unavailable"); } } as never;
  const result = await readTypeSafeUsage(broken);
  assert.equal(result.status, "unavailable");
  assert.equal(result.tracking_started_at, null);
  assert.deepEqual(result.days, []);
});

test("durable usage ledger distinguishes scopes, outcomes, priced subtotals and unknown charges", { skip: !connection, timeout: 20000 }, async () => {
  process.env.DATABASE_URL = connection!;
  const sql = db();
  const nonce = randomUUID();
  try {
    await sql.unsafe(readFileSync(new URL("../../../../db/schema.sql", import.meta.url), "utf8"));
    await sql.unsafe(readFileSync(new URL("../../../../db/typesafe-usage.sql", import.meta.url), "utf8"));
    // This feature's fixtures only; do not clear any other test's rows.
    await sql`delete from public.typesafe_usage_attempts`;

    const ledger = createTypeSafeUsageLedger(sql);
    const empty = await readTypeSafeUsage(sql);
    assert.equal(empty.status, "available");
    assert.ok(empty.tracking_started_at, "tracking start is recorded by the additive migration");
    assert.ok(empty.days.length >= 1);

    // A committed pending row precedes the provider attempt; cache hits create no attempt.
    const priced = randomUUID();
    await ledger.start({ attempt_id: priced, scope: "manual" });
    await ledger.complete(priced, { status: "succeeded", model: "jev-1.14.0", input_tokens: 1000, output_tokens: 500 });

    const failed = randomUUID();
    await ledger.start({ attempt_id: failed, scope: "events" });
    await ledger.complete(failed, { status: "failed", failure_code: "typesafe_unavailable" });

    const unknownModel = randomUUID();
    await ledger.start({ attempt_id: unknownModel, scope: "manual" });
    await ledger.complete(unknownModel, { status: "succeeded", model: "future-model", input_tokens: 10, output_tokens: 0 });

    const pending = randomUUID();
    await ledger.start({ attempt_id: pending, scope: "manual" });

    const usage = await readTypeSafeUsage(sql);
    const day = usage.days.find(d => d.requests === 4)!;
    assert.ok(day, "all four attempts land on the same UTC day");
    assert.equal(day.succeeded, 2);
    assert.equal(day.failed, 1);
    assert.equal(day.pending, 1);
    assert.equal(day.manual_requests, 3);
    assert.equal(day.event_requests, 1);
    assert.equal(day.input_tokens, 1010);
    assert.equal(day.output_tokens, 500);
    // Known priced subtotal: only the exact model attempt is priced; the unknown model is not.
    assert.ok(Math.abs(day.estimated_cost_usd! - 1000 * 0.042 / 1_000_000) < 1e-12);
    assert.equal(day.unknown_cost_requests, 3, "failed, unknown-model and pending attempts keep unknown cost");

    // A completion write for a pending attempt still works and is never double counted.
    await ledger.complete(pending, { status: "succeeded", model: "jev-1.13.0", input_tokens: 200, output_tokens: 0 });
    const after = await readTypeSafeUsage(sql);
    const dayAfter = after.days.find(d => d.requests === 4)!;
    assert.equal(dayAfter.pending, 0);
    assert.equal(dayAfter.succeeded, 3);
    assert.equal(dayAfter.unknown_cost_requests, 2);
  } finally { await closeDb(); delete process.env.DATABASE_URL; }
});
