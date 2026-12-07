import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { closeDb, db } from "@rarebird/db";
import { ATTENTION_MAPPINGS_SQL } from "./attention-assessment-sources.js";
const connection = process.env.RAREBIRD_INTELLIGENCE_TEST_DATABASE_URL;
if (connection) {
  const url = new URL(connection);
  if (!["localhost", "127.0.0.1"].includes(url.hostname) || url.pathname !== "/rarebird_intelligence_test") throw Error("Dedicated local database required");
}
const previousSQL = `select j.beat_id,r.report_id,m.event_id,r.title,r.url,r.source,r.provider_uri,r.published_at,r.first_seen_at,a.excerpt,j.status,j.p1,j.p2,
    j.novelty_probability,j.materiality_probability,j.model,j.request_hash,j.scored_at
    from public.event_flow_reports r join public.event_flow_jobs j on j.left_report_id=r.report_id and j.kind='mapping'
    left join public.event_flow_members m on m.report_id=r.report_id
    left join public.news_articles a on a.id=r.source_news_id
      and date_trunc('milliseconds',a.first_indexed_at)=date_trunc('milliseconds',r.first_seen_at)
      and a.title=r.title and a.url=r.url and a.source=r.source and a.provider_uri=r.provider_uri
    where r.published_at>=to_timestamp($1)-interval '24 hours' and r.published_at<=to_timestamp($1)
    order by r.published_at desc,r.report_id,j.beat_id limit $2`;
test("narrow attention selection preserves bounded scores and exact original excerpts", { skip: !connection, timeout: 20000 }, async () => {
  process.env.DATABASE_URL = connection!;
  const sql = db();
  try {
    await sql.unsafe(readFileSync(new URL("../../../../db/schema.sql", import.meta.url), "utf8"));
    await sql.unsafe(readFileSync(new URL("../../../../db/event-flow.sql", import.meta.url), "utf8"));
    await sql.unsafe("truncate public.event_flow_reports,public.news_articles cascade");
    await sql.unsafe(`insert into public.news_articles(id,beat_id,provider_uri,title,excerpt,url,source,published_at,first_indexed_at)
      select i,'beat','uri-'||i,'Report '||i,'Literal excerpt '||i,'https://example.com/'||i,'Publisher',
        now()-interval '1 minute',date_trunc('milliseconds',now())+interval '123 microseconds'
      from generate_series(1,30) i;
      insert into public.event_flow_reports(report_id,source_news_id,title,url,source,provider_uri,published_at,first_seen_at)
      select 'report-'||id,id,title,url,source,provider_uri,published_at,
        date_trunc('milliseconds',first_indexed_at)+case when id=5 then interval '1 millisecond' else interval '0 milliseconds' end from public.news_articles;
      insert into public.event_flow_jobs(job_id,kind,left_report_id,beat_id,status,p1,p2,model,request_hash,scored_at)
      select r.report_id||'-'||b,'mapping',r.report_id,'beat-'||b,
        case when b=1 then 'scored' when b=2 then 'pending' else 'failed' end,
        case when b=1 then .99 end,case when b=1 then .9 end,
        case when b=1 then 'jev-test' end,case when b=1 then 'hash' end,case when b=1 then now() end
        from public.event_flow_reports r cross join generate_series(1,3) b`);
    const now = Date.now()/1000;
    for (const limit of [1,17,100]) {
      const expected = await sql.unsafe(previousSQL,[now,limit]);
      const actual = await sql.unsafe(ATTENTION_MAPPINGS_SQL,[now,limit]);
      actual.sort((a,b) => Number(a.selection_order)-Number(b.selection_order));
      assert.deepEqual(actual.map(({ selection_order: _order, ...row }) => row),[...expected]);
      if (limit === 100) {
        assert.equal(actual.length,90);
        assert.equal(actual.filter(r => r.report_id === 'report-5' && r.excerpt === null).length,3);
        assert.ok(actual.some(r => r.status === 'failed'));
      }
    }
  } finally { await closeDb(); }
});
