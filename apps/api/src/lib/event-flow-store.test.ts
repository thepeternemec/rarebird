import assert from "node:assert/strict";
import { randomUUID, createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { db, closeDb } from "@rarebird/db";
import { EventFlowResponseSchema, StockAttentionResponseSchema, NewsPageSchema, SEED_BEATS } from "@rarebird/contracts";
import { readStockAttention } from "./stock-attention-store.js";
import { acquireEventLease, readEventFlow, reserveEventSpend, runEventScoring } from "./event-flow-store.js";
import { eventConfig, jobId, type EventJob } from "./event-flow.js";
import { usefulNewsPage } from "./useful-news.js";
import { newsPage } from "./news.js";
import { callNewsTool } from "./news-routes.js";
import type { TypeSafeInput, TypeSafeResult } from "./typesafe.js";

const connection = process.env.RAREBIRD_INTELLIGENCE_TEST_DATABASE_URL;
if (connection) {
  const url = new URL(connection);
  if (!["localhost", "127.0.0.1"].includes(url.hostname) || url.pathname !== "/rarebird_intelligence_test")
    throw new Error("Event-flow integration tests require the dedicated localhost test database.");
}
// Single sequential scenario: the deployment-wide lease/budget is intentionally shared.
test("persistent events: immutable originals, append across batches, reuse, conservative pairs, limits and failed calls", { skip: !connection }, async () => {
  process.env.DATABASE_URL = connection!;
  const sql = db();
  const apple = SEED_BEATS.find(a => a.ticker === "AAPL")!;
  const btc = SEED_BEATS.find(a => a.ticker === "BTC" && a.asset === "crypto")!;
  const nonce = randomUUID();
  const config = eventConfig(name => ({ EVENT_SCORING_ENABLED: "true", TYPESAFE_API_KEY: "test-stub-only",
    EVENT_SCORING_DAILY_QUESTION_CAP: "100", EVENT_SCORING_DAILY_USD_CAP: "10", EVENT_SCORING_REQUEST_USD_RESERVE: "0.25" } as Record<string,string>)[name]);
  let calls = 0, fail = false;
  const evaluate = async (input: TypeSafeInput): Promise<TypeSafeResult> => {
    calls++;
    if (fail) throw new Error("simulated ambiguous provider failure");
    return { model: "fixture-model",answers: Object.fromEntries(Object.keys(input.questions).map(key => [key,{ type: "noul" as const,noul: key.endsWith("_1") ? 0.96 : 0.82 }])),
      usage: { input_tokens: 100,output_tokens: 20 },request_id: "fixture-"+calls,request_hash: createHash("sha256").update(JSON.stringify(input)).digest("hex"),cached: false };
  };
  const market = async () => ({ provider: null,instrument: null,status: "unsupported" as const,price_usd: null,observed_at: null,source_url: null });
  const advanceMinute = async () => {
    await sql`update event_flow_state set last_reserved_at=now()-interval '2 minutes' where singleton`;
    await sql`update event_flow_budget set last_reserved_at=now()-interval '2 minutes' where day=(now() at time zone 'UTC')::date`;
  };
  const insert = async (title: string, beat = apple.beat_id, url = "https://example.com/"+randomUUID()) => {
    const [row] = await sql`insert into news_articles(beat_id,provider_uri,title,excerpt,url,source,published_at)
      values(${beat},${randomUUID()},${title},'',${url},'Fixture Wire',now()-interval '1 minute') returning id::text`;
    return "r_"+row!.id;
  };
  try {
    await sql.unsafe(readFileSync(new URL("../../../../db/schema.sql",import.meta.url),"utf8"));
    await sql.unsafe(readFileSync(new URL("../../../../db/event-flow.sql",import.meta.url),"utf8"));
    // Only this feature's fixtures, in the guarded dedicated local test DB.
    await sql`truncate event_flow_jobs,event_flow_members,event_flow_events,event_flow_reports,event_flow_requests,event_flow_budget,event_flow_state,event_flow_priority_sources restart identity`;
    await sql`insert into event_flow_state(singleton) values(true)`;
    // Start after earlier fixtures; do not remove any other test's news rows.
    const [max] = await sql`select coalesce(max(id),0)::text as id from news_articles`;
    // Earlier discovery fixtures insert explicit IDs without advancing the sequence.
    // Keep new fixture rows beyond that cursor in this dedicated test database.
    await sql`select setval(pg_get_serial_sequence('public.news_articles','id'), greatest(${max!.id}::bigint, 1), true)`;
    await sql`update event_flow_state set source_cursor=${max!.id}::bigint,lease_token=null,lease_until=null,last_reserved_at=null where singleton`;
    await sql`insert into event_flow_budget(day) values((now() at time zone 'UTC')::date) on conflict do nothing`;
    await sql`update event_flow_budget set questions_reserved=0,requests_reserved=0,usd_reserved=0,last_reserved_at=null where day=(now() at time zone 'UTC')::date`;
    const a = await insert("Apple launches iPhone satellite feature " + nonce);
    assert.equal((await runEventScoring({ sql,config,evaluate,market })).scored, 1);
    let feed = await readEventFlow({ beat_id: apple.beat_id },sql);
    assert.ok(EventFlowResponseSchema.safeParse(feed).success);
    const first = feed.events.find(e => e.reports.some(r => r.report_id===a))!;
    assert.ok(first);
    assert.equal(first.reports[0]!.topics[0]!.identity_probability,0.96);
    assert.equal(first.reports[0]!.topics[0]!.novelty_probability,0.82);
    assert.equal(first.reports[0]!.topics[0]!.materiality_probability,0.82);
    assert.equal(first.reports[0]!.topics[0]!.positive_development_probability,0.82);
    assert.equal(first.reports[0]!.topics[0]!.negative_development_probability,0.82);
    const agentFeed=await callNewsTool("rarebird_scored_feed",{beat_id:apple.beat_id,limit:10}) as Awaited<ReturnType<typeof readEventFlow>>;
    assert.equal(agentFeed.events[0]!.reports[0]!.topics[0]!.identity_probability,0.96);
    assert.equal(first.reports[0]!.topics[0]!.model,"fixture-model");
    assert.ok(first.reports[0]!.topics[0]!.request_hash);
    await assert.rejects(() => sql`update event_flow_reports set title='mutation' where report_id=${a}`, /immutable/);
    await assert.rejects(() => sql`update event_flow_jobs set p1=0.1 where left_report_id=${a} and status='scored'`, /immutable/);
    await advanceMinute();
    const b = await insert("Apple launches iPhone satellite feature additional reporting " + nonce);
    const secondRun = await runEventScoring({ sql,config,evaluate,market });
    assert.equal(secondRun.scored,2);
    feed = await readEventFlow({ beat_id: apple.beat_id },sql);
    const updated = feed.events.find(e => e.event_id===first.event_id)!;
    assert.deepEqual(updated.reports.map(r => r.report_id),[a,b]);
    assert.ok(updated.version > first.version);
    assert.equal(updated.relationships[0]!.same_event_probability,0.96);
    assert.equal(updated.relationships[0]!.duplicate_probability,0.82);
    await runEventScoring({ sql,config,evaluate,market });
    assert.equal(calls,2,"scores are reused, not charged again on a repeated cron");
    const [budget] = await sql`select * from event_flow_budget where day=(now() at time zone 'UTC')::date`;
    assert.equal(Number(budget!.questions_reserved),14); // Two mappings (6 each) and one pair (2).
    assert.equal(Number(budget!.usd_reserved),0.5);

    // A different topic has independently scored multi-topic hints from exact source retrieval.
    await advanceMinute();
    const sharedUrl = "https://example.com/"+randomUUID();
    const c = await insert("Apple Bitcoin shared headline " + nonce,apple.beat_id,sharedUrl);
    await insert("Apple Bitcoin shared headline " + nonce,btc.beat_id,sharedUrl);
    await runEventScoring({ sql,config,evaluate,market });
    const mappings = await sql`select beat_id from event_flow_jobs where left_report_id=${c} and kind='mapping'`;
    assert.ok(mappings.some(j => j.beat_id===apple.beat_id) && mappings.some(j => j.beat_id===btc.beat_id));
    const copies = await sql`select report_id from event_flow_reports where url=${sharedUrl}`;
    assert.equal(copies.length, 1, "one shared source original must not become one event per retrieval topic");

    // Terminal failures retain null probabilities and do not automatically recharge.
    await advanceMinute();
    const d = await insert("Unrelated capital allocation decision " + nonce);
    fail = true;
    assert.equal((await runEventScoring({ sql,config,evaluate,market })).status,"failed");
    const afterFailureCalls = calls;
    fail = false;
    await runEventScoring({ sql,config,evaluate,market });
    assert.equal(calls,afterFailureCalls);
    const failed = await sql`select status,p1,p2 from event_flow_jobs where left_report_id=${d}`;
    assert.equal(failed[0]!.status,"failed");
    assert.equal(failed[0]!.p1,null);
    assert.equal(failed[0]!.p2,null);
    feed = await readEventFlow({ beat_id: apple.beat_id,limit: 1 },sql);
    assert.equal(feed.pagination.has_more,true);
    const next = await readEventFlow({ beat_id: apple.beat_id,limit: 1,before: feed.pagination.next_before! },sql);
    assert.notEqual(next.events[0]!.event_id,feed.events[0]!.event_id);

    // One deployment-wide lease wins, including across concurrent callers.
    const tokens = [randomUUID(),randomUUID()];
    const leases = await Promise.all(tokens.map(t => acquireEventLease(sql,t)));
    assert.equal(leases.filter(Boolean).length,1);
    const winner = tokens[leases.findIndex(Boolean)]!;
    // Cap denial reserves nothing and leaves the job pending.
    const job: EventJob = { job_id: jobId("mapping",d,btc.beat_id),kind: "mapping",left_report_id: d,right_report_id: null,beat_id: btc.beat_id };
    await sql`insert into event_flow_jobs(job_id,kind,left_report_id,beat_id) values(${job.job_id},'mapping',${d},${btc.beat_id}) on conflict do nothing`;
    await advanceMinute();
    assert.equal(await reserveEventSpend(sql,winner,{ ...config,dailyQuestions: 2 },[job],"fixture-hash"),false);
    const [stillPending] = await sql`select status from event_flow_jobs where job_id=${job.job_id}`;
    assert.equal(stillPending!.status,"pending");
    // A successful reservation followed by a process crash is terminal, never a free retry.
    assert.equal(await reserveEventSpend(sql,winner,config,[job],"fixture-crash-hash"),true);
    const [reserved] = await sql`select questions_reserved,usd_reserved from event_flow_budget where day=(now() at time zone 'UTC')::date`;
    await sql`update event_flow_state set lease_until=now()-interval '1 second' where singleton`;
    const recovery = randomUUID();
    assert.equal(await acquireEventLease(sql,recovery),true);
    const [interrupted] = await sql`select status,error_code,p1,p2 from event_flow_jobs where job_id=${job.job_id}`;
    assert.equal(interrupted!.status,"failed");
    assert.equal(interrupted!.error_code,"interrupted_ambiguous_request");
    assert.equal(interrupted!.p1,null);
    const [retained] = await sql`select questions_reserved,usd_reserved from event_flow_budget where day=(now() at time zone 'UTC')::date`;
    assert.equal(retained!.questions_reserved,reserved!.questions_reserved);
    assert.equal(retained!.usd_reserved,reserved!.usd_reserved);
    // Global clock still throttles after day-ledger clock is cleared (e.g. UTC rollover).
    const ether = SEED_BEATS.find(a => a.ticker==='ETH' && a.asset==='crypto')!;
    const throttled = { ...job,job_id: jobId('mapping',d,ether.beat_id),beat_id: ether.beat_id };
    await sql`insert into event_flow_jobs(job_id,kind,left_report_id,beat_id) values(${throttled.job_id},'mapping',${d},${ether.beat_id})`;
    await sql`update event_flow_budget set last_reserved_at=null where day=(now() at time zone 'UTC')::date`;
    assert.equal(await reserveEventSpend(sql,recovery,config,[throttled],'fixture-minute-hash'),false);
    await advanceMinute();
    assert.equal(await reserveEventSpend(sql,recovery,{ ...config,dailyUsd: 0.01 },[throttled],'fixture-spend-hash'),false);
    await sql`update event_flow_jobs set status='failed',error_code='fixture_cleanup' where job_id=${throttled.job_id} and status='pending'`;
    await sql`update event_flow_state set lease_token=null,lease_until=null,status='idle' where singleton`;
    assert.equal(calls,afterFailureCalls,"reads and lease recovery never call the provider");

    // A long old queue cannot starve four-hour stock evidence; its cursor and progress are preserved.
    const [beforePriority] = await sql`select source_cursor::text from event_flow_state where singleton`;
    const oldIds: string[] = [];
    for (let index = 0; index < 30; index++) {
      const [row] = await sql`insert into news_articles(beat_id,provider_uri,title,excerpt,url,source,published_at)
        values(${apple.beat_id},${randomUUID()},${'Historical fixture '+index+' '+nonce},'',${'https://example.com/old/'+randomUUID()},'Old Fixture',now()-interval '8 hours') returning *`;
      const id = 'r_'+row!.id; oldIds.push(id);
      await sql`insert into event_flow_reports(report_id,source_news_id,title,url,source,provider_uri,published_at,first_seen_at)
        values(${id},${row!.id},${row!.title},${row!.url},${row!.source},${row!.provider_uri},${row!.published_at},${row!.first_indexed_at})`;
      await sql`insert into event_flow_jobs(job_id,kind,left_report_id,beat_id)
        values(${jobId('mapping',id,apple.beat_id)},'mapping',${id},${apple.beat_id})`;
    }
    const fresh = await insert('Apple reveals a new chip architecture '+nonce);
    await advanceMinute();
    const priorityRun=await runEventScoring({ sql,config: { ...config,dailyQuestions: null,dailyUsd: null },evaluate,market });
    assert.ok(priorityRun.scored>0 && priorityRun.scored<=24);
    const [boundedRequest]=await sql`select questions from event_flow_requests order by reserved_at desc limit 1`;
    assert.ok(boundedRequest!.questions<=100,"six-question mappings must trim the candidate batch before any provider call");
    const [freshScore] = await sql`select status from event_flow_jobs where kind='mapping' and left_report_id=${fresh}`;
    assert.equal(freshScore!.status,'scored');
    const [oldProgress] = await sql`select count(*) filter(where status='scored')::int as scored,
      count(*) filter(where status='pending')::int as pending from event_flow_jobs where kind='mapping' and left_report_id in ${sql(oldIds)}`;
    assert.ok(oldProgress!.scored>=12 && oldProgress!.pending>0);
    const [afterPriority] = await sql`select source_cursor::text,priority_source_cursor::text from event_flow_state where singleton`;
    assert.equal(afterPriority!.source_cursor,beforePriority!.source_cursor,'priority ingestion must never skip catch-up originals');
    assert.ok(BigInt(afterPriority!.priority_source_cursor)>BigInt(afterPriority!.source_cursor));
    const [sampled] = await sql`select beat_id from event_flow_priority_sources where source_news_id=${fresh.slice(2)}::bigint`;
    assert.equal(sampled!.beat_id,apple.beat_id,'priority source ledger records actual sampling without replacing originals');
    const attention = await readStockAttention({},sql);
    assert.ok(StockAttentionResponseSchema.safeParse(attention).success,'actual read-only transaction and array parameters');
    assert.ok(attention.ranking.some(stock=>stock.evidence.some(e=>e.report_id===fresh)));

    const beforeEvidenceReads = calls;
    // Public ticker reads must gate before pagination, not return word collisions or raw fallbacks.
    process.env.RAREBIRD_CURSOR_SECRET = "evidence-integration-fixture";
    const fixture = async (title: string, identity: number | null, relevance: number | null, age = "1 minute", beat = apple.beat_id, materiality: number | null = .56) => {
      const id = await insert(title, beat);
      const [row] = await sql`select * from news_articles where id=${id.slice(2)}::bigint`;
      await sql`insert into event_flow_reports(report_id,source_news_id,title,url,source,provider_uri,published_at,first_seen_at)
        values(${id},${row!.id},${row!.title},${row!.url},${row!.source},${row!.provider_uri},now()-${age}::interval,${row!.first_indexed_at})`;
      await sql`insert into event_flow_jobs(job_id,kind,left_report_id,beat_id,status,p1,p2,model,request_hash,scored_at,
          novelty_probability,materiality_probability,positive_development_probability,negative_development_probability)
        values(${jobId('mapping',id,beat)},'mapping',${id},${beat},${identity===null?'pending':'scored'},${identity},${relevance},
          ${identity===null?null:'jev-1.14.0'},${identity===null?null:'fixture-original'},${identity===null?null:new Date()},.39,${materiality},.12,.51)`;
      await sql`insert into event_flow_events(event_id,anchor_report_id) values(${'ev_'+id},${id})`;
      await sql`insert into event_flow_members(report_id,event_id) values(${id},${'ev_'+id})`;
      return id;
    };
    const comparison = await fixture('Apple vs ASML: better buy? '+nonce,.94,.79,'1 minute',apple.beat_id,.12);
    const unknownMateriality = await fixture('Apple unknown materiality '+nonce,.94,.79,'1 minute',apple.beat_id,null);
    const wallet = await fixture('Apple wallet lawsuit motion '+nonce,.92,.87);
    const pending = await fixture('Apple signs a major supply agreement '+nonce,null,null);
    const pending2 = await fixture('Apple raises production guidance '+nonce,null,null);
    const duplicate = await fixture('  Apple   wallet lawsuit motion '+nonce,.99,.99);
    const paraphrase = await fixture('Apple files new motion in wallet litigation '+nonce,.99,.99);
    await sql`insert into event_flow_jobs(job_id,kind,left_report_id,right_report_id,status,p1,p2,model,request_hash,scored_at)
      values(${jobId('pair',wallet,paraphrase)},'pair',${[wallet,paraphrase].sort()[0]!},${[wallet,paraphrase].sort()[1]!},'scored',.99,.96,'jev-1.14.0','fixture-duplicate',now())`;
    for (let i=0;i<22;i++) await fixture('Golden Apple teaching award '+nonce+' '+i,.08,.08);
    const stale = await fixture('Apple old accepted story '+nonce,.99,.99,'25 hours');
    const futureReport = await fixture('Apple future dated story '+nonce,.99,.99,'-1 hour');
    const otherAsset = await fixture('Bitcoin network update '+nonce,.99,.99,'1 minute',btc.beat_id);
    const clean = await usefulNewsPage(apple.beat_id,undefined,sql);
    assert.ok(clean.items.some(r=>r.report_id===wallet));
    assert.equal(NewsPageSchema.parse(clean).items.find(r=>r.report_id===wallet)!.judgments!.model,'jev-1.14.0','shared wire schema retains attached original scores');
    assert.ok(clean.items.every(r=>r.judgments.identity>=.9 && r.judgments.relevance>=.65 && r.judgments.materiality>=.4));
    for (const id of [pending,pending2,duplicate,paraphrase,stale,futureReport,otherAsset,comparison,unknownMateriality]) assert.ok(!clean.items.some(r=>r.report_id===id),id);
    assert.ok(clean.coverage.rejected_reports>=22);
    assert.ok(clean.coverage.unscored_reports>=2);
    assert.equal(clean.coverage.status,'partial');
    assert.equal(clean.items.find(r=>r.report_id===wallet)!.judgments.materiality,.56);
    const gated = await readEventFlow({beat_id:apple.beat_id,limit:1},sql,true);
    assert.equal(gated.events.length,1,'rejected/future/stale groups cannot consume the accepted page limit');
    assert.equal(gated.events[0]!.reports[0]!.report_id,wallet,'duplicates are suppressed even across event pages');
    const raw = await readEventFlow({beat_id:apple.beat_id,limit:50},sql);
    assert.ok(raw.events.some(e=>e.reports.some(r=>r.title.startsWith('Golden Apple teaching'))),'diagnostic scores remain available');
    const rawNews = await newsPage(apple.beat_id);
    assert.ok(rawNews.items.some(r=>r.title.startsWith('Golden Apple teaching')),'raw REST ingestion candidates remain available');
    const baseline = await usefulNewsPage(apple.beat_id,undefined,sql);
    await sql`update event_flow_jobs set status='scored',p1=.98,p2=.9,model='jev-1.14.0',request_hash='fixture-late-score',scored_at=now()
      where left_report_id in ${sql([pending,pending2])} and kind='mapping'`;
    const changes = await usefulNewsPage(apple.beat_id,baseline.cursor,sql);
    assert.deepEqual(changes.items.map(r=>r.report_id),[pending,pending2],'late scoring appears after a baseline and timestamp ties retain both reports');
    const empty = await usefulNewsPage(apple.beat_id,changes.cursor,sql);
    assert.deepEqual(empty.items,[],'changes do not replay already processed scores');
    const history = await usefulNewsPage(apple.beat_id,changes.history_cursor,sql,true);
    assert.ok(!history.items.some(r=>r.report_id===pending2),'history cursor is an exclusive boundary');
    const mcpNews = await callNewsTool('rarebird_news',{beat_id:apple.beat_id}) as typeof clean;
    assert.ok(mcpNews.items.every(r=>r.judgments.identity>=.9 && r.judgments.relevance>=.65 && r.judgments.materiality>=.4));
    const coreFeed = await callNewsTool('rarebird_feed',{asset:apple.beat_id}) as typeof clean & {asset:{beat_id:string}};
    assert.equal(coreFeed.asset.beat_id,apple.beat_id);
    assert.ok(coreFeed.items.some(r=>r.report_id===wallet));
    assert.ok(coreFeed.items.every(r=>r.judgments.identity>=.9 && r.judgments.relevance>=.65 && r.judgments.materiality>=.4));
    const coreChanges = await callNewsTool('rarebird_feed',{asset:apple.beat_id,cursor:changes.cursor}) as typeof clean;
    assert.deepEqual(coreChanges.items,[],'the consolidated feed reuses the saved completion cursor without replay');
    await assert.rejects(()=>callNewsTool('rarebird_changes',{beat_id:apple.beat_id,cursor:rawNews.cursor}),/invalid/,'raw cursors must require an accepted-evidence baseline');
    assert.equal(calls,beforeEvidenceReads,'public evidence reads do not call Jev');
  } finally { await closeDb(); delete process.env.DATABASE_URL; }
});
