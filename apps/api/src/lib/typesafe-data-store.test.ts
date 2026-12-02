import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { db, closeDb } from "@rarebird/db";
import { SEED_BEATS, TypeSafeDataResponseSchema } from "@rarebird/contracts";
import { createTypeSafeUsageLedger } from "./typesafe-usage.js";
import { readTypeSafeData } from "./typesafe-data.js";
const connection = process.env.RAREBIRD_INTELLIGENCE_TEST_DATABASE_URL;
if (connection) {
  const url = new URL(connection);
  if (!["localhost", "127.0.0.1"].includes(url.hostname) || url.pathname !== "/rarebird_intelligence_test") throw new Error("TypeSafe data tests require the dedicated local test DB.");
}
test("all retained TypeSafe calls: exact capture, excluded/unmaterialized judgments, failures, legacy boundaries and stable pagination", { skip: !connection }, async () => {
  process.env.DATABASE_URL = connection!;
  const sql = db(), apple = SEED_BEATS.find(a => a.ticker === "AAPL")!.beat_id;
  const bitcoin = SEED_BEATS.find(a => a.ticker === "BTC" && a.asset === "crypto")!.beat_id;
  try {
    for (const file of ["schema.sql", "event-flow.sql", "typesafe-usage.sql"]) await sql.unsafe(readFileSync(new URL("../../../../db/"+file, import.meta.url), "utf8"));
    // Dedicated, guarded test database, after other event tests; no production connection permitted.
    await sql`truncate event_flow_jobs,event_flow_members,event_flow_events,event_flow_reports,event_flow_requests,event_flow_budget,event_flow_state restart identity`;
    await sql`delete from typesafe_usage_attempts`;
    const group = randomUUID(), capturedGroup = randomUUID();
    for (const token of [group, capturedGroup]) await sql`insert into event_flow_requests(run_token,model,request_hash,questions,usd_reserved,status,completed_at)
      values(${token},'jev-legacy','historical-hash',6,0.25,'completed',now())`;
    for (const id of [1,2]) await sql`insert into event_flow_reports(report_id,source_news_id,title,url,source,provider_uri,published_at,first_seen_at)
      values(${'r_'+id},${id},${id === 1 ? 'An orchard reports its harvest' : 'A second original report'},${'https://example.com/'+id},'Original Wire',${'fixture-'+id},now()-interval '4 days',now())`;
    const jobs = [
      { id: 'excluded-apple', kind: 'mapping', left: 'r_1', right: null, beat: apple, p1: .01, p2: .02 },
      { id: 'bitcoin-mapping', kind: 'mapping', left: 'r_2', right: null, beat: bitcoin, p1: .7, p2: .3 },
      { id: 'pair', kind: 'pair', left: 'r_1', right: 'r_2', beat: null, p1: 0, p2: .99 },
    ];
    for (const job of jobs) await sql`insert into event_flow_jobs(job_id,kind,left_report_id,right_report_id,beat_id,status,p1,p2,model,request_hash,request_id,scored_at,run_token,market)
      values(${job.id},${job.kind},${job.left},${job.right},${job.beat},'scored',${job.p1},${job.p2},'jev-returned','stored-hash','provider-old',now(),${group},'{"price_usd":123}'::jsonb)`;
    const ledger = createTypeSafeUsageLedger(sql), attempt = randomUUID();
    const input = { model: 'jev-requested', state: { asset: { beat_id: apple }, headlines: [{ title: 'Unmodified public title', source: 'Wire', url: 'https://example.com/new' }] }, questions: { identity_0: { type: 'noul', criteria: { true: 'Matches', false: 'Unrelated' } } } };
    const output = { model: 'jev-1.14.0', answers: { identity_0: { type: 'noul', noul: .01 } }, usage: { input_tokens: 123, output_tokens: 4 } };
    await ledger.start({ attempt_id: attempt, scope: 'events', request: { input, request_hash: 'exact-hash', asset_ids: [apple], group_id: capturedGroup } });
    const during = await readTypeSafeData({beat_id: apple}, sql);
    assert.equal(during.records.find(r => r.id === 'a_'+attempt)?.status, 'pending');
    assert.equal(during.records.find(r => r.id === 'a_'+attempt)?.output, null);
    await ledger.complete(attempt, { status: 'succeeded', model: output.model, ...output.usage, output, request_id: 'provider-new' });
    const failure = randomUUID();
    await ledger.start({ attempt_id: failure, scope: 'events', request: { input, request_hash: 'failed-hash', asset_ids: [apple] } });
    await ledger.complete(failure, {status: 'failed', failure_code: 'typesafe_invalid_response'});
    const oldManual = randomUUID();
    await ledger.start({attempt_id: oldManual, scope: 'manual'});
    await ledger.complete(oldManual, {status: 'succeeded',model: 'jev-old', input_tokens: 10, output_tokens: 2});
    const all = TypeSafeDataResponseSchema.parse(await readTypeSafeData({limit: 20}, sql));
    assert.equal(all.status, 'ready'); assert.equal(all.records.length, 4, 'full capture replaces its historical event request, never counted twice');
    const full = all.records.find(r => r.id === 'a_'+attempt)!;
    assert.deepEqual(full.input,input); assert.deepEqual(full.output,output);
    assert.equal(full.requested_model,'jev-requested'); assert.equal(full.model,'jev-1.14.0');
    assert.equal(full.question_count,1); assert.equal(full.request_id,'provider-new'); assert.equal(full.input_tokens,123);
    const failed = all.records.find(r => r.id === 'a_'+failure)!;
    assert.equal(failed.status,'failed'); assert.equal(failed.output,null); assert.deepEqual(failed.input,input); assert.equal(failed.input_tokens,null);
    const legacy = all.records.find(r => r.id === 'l_'+group)!;
    assert.equal(legacy.capture,'legacy'); assert.equal(legacy.input,null); assert.equal(legacy.output,null);
    assert.equal(legacy.stored_judgments.length,3, 'all judgments survive without event membership, acceptance or source-age filtering');
    assert.equal(legacy.stored_judgments.find(j => j.job_id === 'excluded-apple')!.probability_1,.01);
    assert.equal(legacy.stored_judgments.find(j => j.kind === 'pair')!.probability_1,0);
    const manual = all.records.find(r => r.id === 'a_'+oldManual)!;
    assert.equal(manual.scope,'manual'); assert.equal(manual.question_count,null); assert.equal(manual.input,null);
    const selected = await readTypeSafeData({beat_id: apple},sql);
    assert.deepEqual(new Set(selected.records.map(r => r.id)),new Set(['a_'+attempt,'a_'+failure,'l_'+group]));
    const btc = await readTypeSafeData({beat_id: bitcoin},sql);
    assert.deepEqual(btc.records.map(r => r.id),['l_'+group]);
    // Microsecond precision is retained in the cursor; JS Date alone would skip tied rows.
    await sql`update typesafe_usage_attempts set started_at='2026-12-01T12:00:00.123456Z'::timestamptz`;
    await sql`update event_flow_requests set reserved_at='2026-12-01T12:00:00.123456Z'::timestamptz`;
    const seen: string[] = []; let before: string | undefined;
    do { const page = await readTypeSafeData({limit: 1,...(before ? {before} : {})}, sql); assert.equal(page.status,'ready'); seen.push(...page.records.map(r => r.id)); before=page.pagination.next_before ?? undefined; } while(before);
    assert.equal(seen.length,4); assert.equal(new Set(seen).size,4);
  } finally { await closeDb(); delete process.env.DATABASE_URL; }
});
