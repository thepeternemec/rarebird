import { test } from "node:test";
import assert from "node:assert/strict";
import { emptyMemory, iso, RETENTION_MS } from "./memory.js";
import { snapshotStatus } from "./status.js";
const now = Date.parse("2026-12-12T12:00:00Z");
test("status observes saved data without claiming availability for missing or expired batches", () => {
  const saved = emptyMemory();
  assert.equal(snapshotStatus(saved, now).status, "unavailable");
  saved.generated_at = iso(now - 60_000); saved.coverage.scoring = "partial";
  assert.equal(snapshotStatus(saved, now).status, "partial");
  assert.equal(snapshotStatus(saved, now + 13 * 60_000).status, "unavailable");
  saved.reports.push({ id: "expired", title: "Expired reporting", url: "https://example.test/report", source: "Example", published_at: iso(now - RETENTION_MS), first_seen_at: iso(now - 1000), candidates: [], scores: {} });
  assert.equal(snapshotStatus(saved, now).reports, 0);
  assert.equal(saved.reports.length, 1, "read-only status does not mutate evidence");
});
