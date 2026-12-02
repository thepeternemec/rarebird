import assert from "node:assert/strict";
import test from "node:test";
import { coalesceEventGroups, sameOriginalReport } from "./event-grouping.js";
import type { EventFlowResponse, EventReport, EventRelationship } from "./event-flow.js";
const at = "2026-12-02T14:00:00.000Z";
const report = (id: string, title = "Apple launches a new device", source = "Wire"): EventReport => ({ report_id: id, title, source, url: `https://example.com/${id}`, published_at: at, first_seen_at: at, topics: [] });
const event = (id: string, row: EventReport, relationships: EventRelationship[] = []): EventFlowResponse["events"][number] => ({ event_id: id, version: 1, title: row.title, first_recorded_at: at, updated_at: at, status: "scored", reports: [row], relationships });
const pair = (a: string, b: string, probability: number | null): EventRelationship => ({ left_report_id: a, right_report_id: b, same_event_probability: probability, duplicate_probability: .95, status: probability === null ? "pending" : "scored", scored_at: at, model: "fixture", request_hash: "fixture" });
test("feed copies with rotating URLs coalesce, while new facts and later recurring headlines stay distinct", () => {
  const a = report("A"), b = report("B");
  assert.equal(sameOriginalReport(a, b), true);
  assert.equal(sameOriginalReport(a, { ...b, title: "Apple delays a new device" }), false);
  assert.equal(sameOriginalReport(a, { ...b, source: "Other publisher" }), false);
  assert.equal(sameOriginalReport(a, { ...b, published_at: "2026-12-01T14:00:00.000Z" }), false);
  const result = coalesceEventGroups([event("first", a), event("second", b)]);
  assert.equal(result.length, 1); assert.equal(result[0]!.reports.length, 2);
});
test("completed late pair judgments reconcile existing events without requiring new inference", () => {
  const a = event("first", report("A"));
  const b = event("second", report("B", "A second publisher covers the same launch", "Journal"), [pair("A", "B", .96)]);
  const result = coalesceEventGroups([a, b]);
  assert.equal(result.length, 1); assert.deepEqual(result[0]!.reports.map(row => row.report_id), ["A", "B"]);
  assert.equal(a.reports.length, 1, "source snapshots must not be mutated");
});
test("no transitive event merging: A–B and B–C cannot substitute for an unscored A–C relationship", () => {
  const a = event("first", report("A", "Apple releases device", "A"));
  const b = event("second", report("B", "Apple launch details", "B"), [pair("A", "B", .99)]);
  const c = event("third", report("C", "Apple announces later expansion", "C"), [pair("B", "C", .99)]);
  assert.equal(coalesceEventGroups([a, b, c]).length, 2);
  c.relationships.push(pair("A", "C", .89)); assert.equal(coalesceEventGroups([a, b, c]).length, 2);
  c.relationships[1] = pair("A", "C", .91); assert.equal(coalesceEventGroups([a, b, c]).length, 1);
  b.relationships[0] = pair("A", "B", null); assert.equal(coalesceEventGroups([a, b]).length, 2);
});
test("repeated copies of a multi-report event reuse exact-original identity without losing its pair evidence", () => {
  const a = report("A"), b = report("B", "A second publisher covers the launch", "Journal");
  const first = { ...event("one", a, [pair("A", "B", .98)]), reports: [a, b] };
  const second = { ...event("two", { ...a, report_id: "A-copy" }), reports: [{ ...a, report_id: "A-copy" }, { ...b, report_id: "B-copy" }] };
  assert.equal(coalesceEventGroups([first, second]).length, 1);
});
