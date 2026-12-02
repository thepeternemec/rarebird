import { z } from "zod";
import { SEED_BEATS, type TypeSafeDataResponse, type TypeSafeRecord } from "@rarebird/contracts";
import { db, NewsError } from "./news.js";
const querySchema = z.object({ beat_id: z.string().regex(/^b_[0-9a-f]{12}$/).optional(), limit: z.coerce.number().int().min(1).max(20).default(10), before: z.string().max(500).optional() }).strict();
const iso = (value: unknown) => value == null ? null : (value instanceof Date ? value : new Date(String(value))).toISOString();
export function typeSafeCursor(value?: string) {
  if (!value) return null;
  try {
    if (!/^[A-Za-z0-9_-]+$/.test(value)) throw 0;
    return z.object({ at: z.string().datetime(), id: z.string().regex(/^[al]_[0-9a-f-]{36}$/) }).strict().parse(JSON.parse(Buffer.from(value, "base64url").toString()));
  } catch { throw new NewsError("invalid_cursor", "Use the returned TypeSafe data cursor.", 400); }
}
export async function readTypeSafeData(raw: unknown, override?: ReturnType<typeof db>): Promise<TypeSafeDataResponse> {
  const parsed = querySchema.safeParse(raw);
  if (!parsed.success) throw new NewsError("invalid_request", "Use an exact asset ID and limit from 1–20.", 400);
  const { beat_id: beat, limit, before } = parsed.data;
  if (beat && !SEED_BEATS.some(asset => asset.beat_id === beat)) throw new NewsError("unknown_asset", "Unknown asset.", 404);
  const cursor = typeSafeCursor(before);
  const base: TypeSafeDataResponse = { status: "ready", generated_at: new Date().toISOString(), records: [], pagination: { has_more: false, next_before: null }, limitations: [
    "All retained TypeSafe application attempts in this scope are pageable, including rejected, failed, pending and older-source results. A candidate asset is not an accepted identity.",
    "Full JSON input and validated JSON output are captured only after this capture feature was deployed. Historical calls expose retained judgments and source evidence; missing original payloads are not reconstructed.",
    "Authorization headers, credentials and provider error bodies are never captured or returned. Reads never invoke inference or retry a call. Semantic probabilities are not price forecasts.",
  ] };
  try {
    const sql = override ?? db();
    const rows = await sql`with requests as (
      select 'a_'||a.attempt_id::text as id,'full' as capture,a.scope,a.status,a.started_at,a.completed_at,
        a.response_model as model,d.input->>'model' as requested_model,d.request_hash,d.provider_request_id as request_id,
        d.asset_ids,a.input_tokens::double precision,a.output_tokens::double precision,a.failure_code,
        (select count(*)::int from jsonb_object_keys(d.input->'questions')) as question_count,d.input,d.output,d.group_id
      from typesafe_request_data d join typesafe_usage_attempts a using(attempt_id)
      union all
      select 'l_'||r.run_token::text,'legacy','events',case r.status when 'completed' then 'succeeded' when 'reserved' then 'pending' else r.status end,
        r.reserved_at,r.completed_at,(select j.model from event_flow_jobs j where j.run_token=r.run_token and j.status='scored' limit 1),r.model,r.request_hash,
        (select j.request_id from event_flow_jobs j where j.run_token=r.run_token and j.request_id is not null limit 1),
        array(select distinct m.beat_id from event_flow_jobs j join event_flow_jobs m on m.kind='mapping' and (m.left_report_id=j.left_report_id or m.left_report_id=j.right_report_id)
          where j.run_token=r.run_token),r.input_tokens::double precision,r.output_tokens::double precision,
        (select j.error_code from event_flow_jobs j where j.run_token=r.run_token and j.error_code is not null limit 1),r.questions,null::jsonb,null::jsonb,r.run_token::text
      from event_flow_requests r where not exists(select 1 from typesafe_request_data d where d.group_id=r.run_token::text)
      union all
      select 'a_'||a.attempt_id::text,'legacy',a.scope,a.status,a.started_at,a.completed_at,
        a.response_model,null::text,null::text,null::text,array[]::text[],a.input_tokens::double precision,
        a.output_tokens::double precision,a.failure_code,null::int,null::jsonb,null::jsonb,null::text
      from typesafe_usage_attempts a where a.scope='manual' and not exists(select 1 from typesafe_request_data d where d.attempt_id=a.attempt_id)
    ) select *,to_char(started_at at time zone 'UTC','YYYY-MM-DD"T"HH24:MI:SS.US"Z"') as cursor_at from requests where (${beat ?? null}::text is null or ${beat ?? null}=any(asset_ids))
      and (${cursor?.at ?? null}::text::timestamptz is null or (started_at,id)<(${cursor?.at ?? null}::text::timestamptz,${cursor?.id ?? null}::text))
      order by started_at desc,id desc limit ${limit + 1}`;
    base.pagination.has_more = rows.length > limit;
    const page = rows.slice(0, limit), groups = page.flatMap(row => row.group_id ? [row.group_id] : []);
    const jobs = groups.length ? await sql`select j.*,l.title as left_title,l.source as left_source,l.url as left_url,l.published_at as left_published,
      r.title as right_title,r.source as right_source,r.url as right_url,r.published_at as right_published
      from event_flow_jobs j join event_flow_reports l on l.report_id=j.left_report_id left join event_flow_reports r on r.report_id=j.right_report_id
      where j.run_token::text in ${sql(groups)} order by j.created_at,j.job_id` : [];
    base.records = page.map(({ group_id, cursor_at, ...row }) => ({ ...row, started_at: iso(row.started_at)!, completed_at: iso(row.completed_at),
      stored_judgments: jobs.filter(job => String(job.run_token) === group_id).map(job => ({
        job_id: job.job_id, kind: job.kind, status: job.status, beat_id: job.beat_id,
        left: { report_id: job.left_report_id, title: job.left_title, source: job.left_source, url: job.left_url, published_at: iso(job.left_published) },
        right: job.right_report_id ? { report_id: job.right_report_id, title: job.right_title, source: job.right_source, url: job.right_url, published_at: iso(job.right_published) } : null,
        probability_1: job.p1, probability_2: job.p2, market: job.market ?? null, scored_at: iso(job.scored_at), model: job.model, request_id: job.request_id, request_hash: job.request_hash,
      })),
    })) as TypeSafeRecord[];
    if (base.pagination.has_more && page.length) base.pagination.next_before = Buffer.from(JSON.stringify({ at: page.at(-1)!.cursor_at, id: page.at(-1)!.id })).toString("base64url");
    return base;
  } catch { return { ...base, status: "unavailable", records: [], pagination: { has_more: false, next_before: null } }; }
}
