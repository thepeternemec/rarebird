import assert from "node:assert/strict";
import { test } from "node:test";
import { SEED_BEATS, type EventFlowResponse, type EventReport, type EventRelationship } from "@rarebird/contracts";
import { usefulEventFlow } from "./useful-evidence.js";
import { signCursor, readCursor } from "./news.js";

const apple = SEED_BEATS.find(a => a.ticker === "AAPL")!;
const now = Date.parse("2026-12-07T18:00:00Z");
const report = (id: string, title: string, identity = .92, relevance = .87): EventReport => ({
  report_id: id, title, source: "Payments Dive", url: "https://example.com/" + id,
  published_at: new Date(now - 60000).toISOString(), first_seen_at: new Date(now - 30000).toISOString(),
  topics: [{ ...apple, asset: "equity", status: "scored", identity_probability: identity, relevance_probability: relevance,
    novelty_probability: .39, materiality_probability: .56, positive_development_probability: .12, negative_development_probability: .51,
    model: "jev-1.14.0", request_hash: "original-request", scored_at: new Date(now - 10000).toISOString(), market: null }],
});
function flow(reports: EventReport[], relationships: EventRelationship[] = []): EventFlowResponse {
  return { status: "partial", generated_at: new Date(now).toISOString(), events: [{ event_id: "ev_1", version: 3,
    title: reports[0]!.title, first_recorded_at: new Date(now-30000).toISOString(), updated_at: new Date(now-10000).toISOString(),
    status: "scored", reports, relationships }],
    coverage: { events_returned: 1, reports_returned: reports.length, scored_mappings: reports.length, pending_mappings: 0,
      failed_mappings: 0, scope: "persisted_bounded_candidates", latest_source_at: new Date(now-60000).toISOString(), queued_jobs: 1 },
    processing: { enabled: true, status: "idle", last_run_at: null, last_success_at: null, model: "jev-1.14.0",
      method: "typesafe_semantic_probabilities", daily_question_cap: null, questions_reserved_today: null, reason: null },
    pagination: { limit: 20, has_more: true, next_before: "7" }, limitations: ["Partial bounded coverage."] };
}
test("AAPL evidence excludes apple-snail, award and soda collisions while preserving original wallet judgments", () => {
  const wallet = report("wallet", "Apple wallet lawsuit: latest motion");
  const input = flow([report("snail", "Apple snail discovered", .08, .08), wallet,
    report("award", "Golden Apple teaching award", .12, .05), report("soda", "Apple soda hits shelves", .04, .1)]);
  const result = usefulEventFlow(input, apple.beat_id, now);
  assert.deepEqual(result.events[0]!.reports, [wallet]);
  assert.equal(result.events[0]!.title, wallet.title);
  assert.equal(result.events[0]!.version, 3);
  assert.equal(result.coverage.reports_returned, 1);
  assert.equal(result.status, "partial");
  assert.deepEqual(result.pagination, input.pagination);
  assert.equal(input.events[0]!.reports.length, 4, "diagnostic originals are unchanged");
});
test("missing identity/relevance, other assets, expired/future reports cannot enter the useful feed; low/unknown materiality is withheld and optional judgments stay null", () => {
  const legacy = report("legacy", "Apple files its financial results");
  Object.assign(legacy.topics[0]!, { novelty_probability: null, positive_development_probability: null, negative_development_probability: null });
  const pending = report("pending", "Apple pending story"); Object.assign(pending.topics[0]!, { status: "pending", identity_probability: null, relevance_probability: null });
  const unknown = report("unknown", "Apple missing relevance"); unknown.topics[0]!.relevance_probability = null;
  const other = report("other", "Different asset"); other.topics[0]!.beat_id = "b_000000000001";
  const old = report("old", "Apple old story"); old.published_at = new Date(now-86400001).toISOString();
  const future = report("future", "Apple future story"); future.published_at = new Date(now+1).toISOString();
  const low = report("low", "Apple vs ASML: which stock is a better buy?"); low.topics[0]!.materiality_probability = .12;
  const noMateriality = report("no-materiality", "Apple story without materiality"); noMateriality.topics[0]!.materiality_probability = null;
  const result = usefulEventFlow(flow([pending,unknown,other,old,future,low,noMateriality,legacy]), apple.beat_id, now);
  assert.deepEqual(result.events[0]!.reports, [legacy]);
  assert.equal(result.events[0]!.reports[0]!.topics[0]!.novelty_probability, null);
});
test("duplicate judgments suppress repeats without suppressing a distinct update about the same development", () => {
  const a=report("a","Apple settles wallet litigation"), b=report("b","Apple reaches settlement in wallet case"), c=report("c","Apple publishes settlement terms");
  const pair = (right: string, duplicate: number): EventRelationship => ({ left_report_id: "a", right_report_id: right,
    same_event_probability: .99, duplicate_probability: duplicate, status: "scored", model: "jev-1.14.0", request_hash: "pair", scored_at: new Date(now-10000).toISOString() });
  const result = usefulEventFlow(flow([a,b,c], [pair("b",.96),pair("c",.1)]), apple.beat_id, now);
  assert.deepEqual(result.events[0]!.reports.map(r=>r.report_id), ["a","c"]);
  assert.deepEqual(result.events[0]!.relationships.map(r=>r.right_report_id), ["c"]);
});
test("evidence cursors retain timestamp microseconds/source ID ties and reject raw or history cursor reuse", async () => {
  process.env.RAREBIRD_CURSOR_SECRET = "useful-evidence-fixture-only";
  const position="17966664001234560000000000000000542";
  const cursor=await signCursor(apple.beat_id,position,"evidence_changes");
  assert.equal(await readCursor(cursor,apple.beat_id,"evidence_changes"),position);
  await assert.rejects(()=>readCursor(cursor,apple.beat_id,"changes"),/invalid/);
  await assert.rejects(()=>readCursor(cursor,apple.beat_id,"evidence_history"),/invalid/);
});
