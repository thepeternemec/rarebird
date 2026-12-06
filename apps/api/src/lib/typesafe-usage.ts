import postgres, { type Sql } from "postgres";
import { env } from "@rarebird/db";

export const TYPESAFE_PRICING_SOURCE = "https://docs.typesafe.ai/models" as const;
export const TYPESAFE_PRICING_CHECKED_AT = "2026-12-02" as const;
export type TypeSafeUsageScope = "manual" | "events";
export type TypeSafeUsageCompletion =
  | { status: "succeeded"; model: string; input_tokens: number; output_tokens: number; output?: object; request_id?: string | null }
  | { status: "failed"; failure_code: string };
export interface TypeSafeUsageLedger {
  start(attempt: { attempt_id: string; scope: TypeSafeUsageScope; request?: { input: object; request_hash: string; asset_ids: string[]; group_id?: string } }): Promise<void>;
  complete(attempt_id: string, completion: TypeSafeUsageCompletion): Promise<void>;
}
export type TypeSafeUsageDay = {
  day: string; requests: number; succeeded: number; failed: number; pending: number;
  manual_requests: number; event_requests: number; input_tokens: number; output_tokens: number;
  /** Known priced subtotal, NOT an invoice total; unknown attempts are counted separately. */
  estimated_cost_usd: number | null; unknown_cost_requests: number;
};
export type TypeSafeUsage = {
  scope: "rarebird_typesafe_calls"; timezone: "UTC"; tracking_started_at: string | null;
  pricing_source: typeof TYPESAFE_PRICING_SOURCE; pricing_checked_at: typeof TYPESAFE_PRICING_CHECKED_AT;
  status: "available" | "unavailable"; days: TypeSafeUsageDay[];
};

/** Exact returned model only. Aliases/requested models never establish a price. No invoice dollars are returned by the API. */
export function quoteTypeSafeUsage(model: string, inputTokens: number, outputTokens: number) {
  if (!["jev-1.14.0", "jev-1.13.0"].includes(model)
    || !Number.isSafeInteger(inputTokens) || inputTokens < 0 || !Number.isSafeInteger(outputTokens) || outputTokens < 0) return null;
  return { input_usd_per_million: 0.042, output_usd_per_million: 0,
    pricing_source: TYPESAFE_PRICING_SOURCE, pricing_checked_at: TYPESAFE_PRICING_CHECKED_AT,
    estimated_cost_usd: inputTokens * 0.042 / 1_000_000 };
}

let client: Sql | undefined;
function usageSql(): Sql {
  const url = env("DATABASE_URL");
  if (!url) throw new Error("typesafe_usage_unavailable");
  // Separate bounded pool: accounting cannot wait indefinitely on busy application queries.
  return client ??= postgres(url, { max: 2, prepare: false, connect_timeout: 3, idle_timeout: 20, onnotice: () => {} });
}

/** Bounds pool acquisition as well as execution. A late start can only leave a conservative unknown attempt; no HTTP is sent. */
export async function withTypeSafeUsageDeadline<T>(operation: () => PromiseLike<T>): Promise<T> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    return await Promise.race([Promise.resolve().then(operation), new Promise<never>((_, reject) => {
      timer = setTimeout(() => reject(new Error("typesafe_usage_timeout")), 5_000);
    })]);
  } finally { if (timer) clearTimeout(timer); }
}

async function transaction<T>(sql: Sql, operation: (tx: postgres.TransactionSql) => Promise<T>): Promise<T> {
  return withTypeSafeUsageDeadline(async () => {
    const result = await sql.begin(async tx => {
      await tx`set local lock_timeout = '1s'`;
      await tx`set local statement_timeout = '3s'`;
      return operation(tx);
    });
    return result as T;
  });
}

/** The pending insert is committed before HTTP. Crashes and failed completion writes therefore remain unknown, never zero. */
export function createTypeSafeUsageLedger(sql?: Sql): TypeSafeUsageLedger {
  return {
    async start({ attempt_id, scope, request }) {
      await transaction(sql ?? usageSql(), async tx => {
        const rows = await tx`insert into public.typesafe_usage_attempts (attempt_id, scope)
          select ${attempt_id}::uuid, ${scope} from public.typesafe_usage_tracking where singleton
          returning attempt_id`;
        if (rows.length !== 1) throw new Error("typesafe_usage_tracking_missing");
        if (request) await tx`insert into public.typesafe_request_data(attempt_id,group_id,request_hash,asset_ids,input)
          values(${attempt_id}::uuid,${request.group_id ?? null},${request.request_hash},${tx.array(request.asset_ids)}::text[],${tx.json(request.input as any)})`;
      });
    },
    async complete(attemptId, completion) {
      await transaction(sql ?? usageSql(), async tx => {
        if (completion.status === "failed") {
          // Closed vocabulary, never provider text, errors, credentials, state or answers.
          const code = ["typesafe_unavailable", "typesafe_rate_limited", "typesafe_provider_error", "typesafe_invalid_response"].includes(completion.failure_code)
            ? completion.failure_code : "typesafe_provider_error";
          const rows = await tx`update public.typesafe_usage_attempts set status = 'failed', completed_at = now(), failure_code = ${code}
            where attempt_id = ${attemptId}::uuid and status = 'pending' returning attempt_id`;
          if (rows.length !== 1) throw new Error("typesafe_usage_completion_missing");
        } else {
          const quote = quoteTypeSafeUsage(completion.model, completion.input_tokens, completion.output_tokens);
          const rows = await tx`update public.typesafe_usage_attempts set status = 'succeeded', completed_at = now(),
            response_model = ${completion.model}, input_tokens = ${completion.input_tokens}, output_tokens = ${completion.output_tokens},
            input_usd_per_million = ${quote?.input_usd_per_million ?? null}, output_usd_per_million = ${quote?.output_usd_per_million ?? null},
            pricing_source = ${quote?.pricing_source ?? null}, pricing_checked_at = ${quote?.pricing_checked_at ?? null},
            estimated_cost_usd = ${quote?.estimated_cost_usd ?? null}
            where attempt_id = ${attemptId}::uuid and status = 'pending' returning attempt_id`;
          if (rows.length !== 1) throw new Error("typesafe_usage_completion_missing");
          if (completion.output) await tx`update public.typesafe_request_data set output=${tx.json(completion.output as any)},provider_request_id=${completion.request_id ?? null} where attempt_id=${attemptId}::uuid`;
        }
      });
    },
  };
}

/**
 * Read-only UTC accounting for this application's provider attempts, not account-wide billing.
 * Coverage begins at the additive migration's tracking_started_at; the first UTC day may be partial.
 * Never backfills pre-tracking history or manufactures zero days before tracking began.
 * Latest seven UTC calendar days only, including today's incomplete day. A cache hit is not an attempt.
 * estimated_cost_usd is the known priced subtotal, never a total invoice or a claim that unknown calls were free.
 */
export async function readTypeSafeUsage(sql?: Sql): Promise<TypeSafeUsage> {
  const base = { scope: "rarebird_typesafe_calls", timezone: "UTC", tracking_started_at: null,
    pricing_source: TYPESAFE_PRICING_SOURCE, pricing_checked_at: TYPESAFE_PRICING_CHECKED_AT,
    status: "unavailable", days: [] } as TypeSafeUsage;
  try {
    const rows = await transaction(sql ?? usageSql(), async tx => tx`
      with coverage as (
        select started_at, greatest((started_at at time zone 'UTC')::date,
          (now() at time zone 'UTC')::date - 6) as first_day,
          (now() at time zone 'UTC')::date as last_day
        from public.typesafe_usage_tracking where singleton
      ), totals as (
        select (a.started_at at time zone 'UTC')::date as day,
          count(*)::int as requests,
          count(*) filter (where status = 'succeeded')::int as succeeded,
          count(*) filter (where status = 'failed')::int as failed,
          count(*) filter (where status = 'pending')::int as pending,
          count(*) filter (where scope = 'manual')::int as manual_requests,
          count(*) filter (where scope = 'events')::int as event_requests,
          coalesce(sum(input_tokens), 0)::double precision as input_tokens,
          coalesce(sum(output_tokens), 0)::double precision as output_tokens,
          sum(estimated_cost_usd)::double precision as estimated_cost_usd,
          count(*) filter (where estimated_cost_usd is null)::int as unknown_cost_requests
        from public.typesafe_usage_attempts a cross join coverage c
        where a.started_at >= greatest(c.started_at, c.first_day::timestamp at time zone 'UTC')
          and a.started_at < (c.last_day + 1)::timestamp at time zone 'UTC'
        group by 1
      ) select c.started_at as tracking_started_at, coalesce((
        select jsonb_agg(jsonb_build_object(
          'day', to_char(d.day, 'YYYY-MM-DD'), 'requests', coalesce(t.requests, 0),
          'succeeded', coalesce(t.succeeded, 0), 'failed', coalesce(t.failed, 0), 'pending', coalesce(t.pending, 0),
          'manual_requests', coalesce(t.manual_requests, 0), 'event_requests', coalesce(t.event_requests, 0),
          'input_tokens', coalesce(t.input_tokens, 0), 'output_tokens', coalesce(t.output_tokens, 0),
          'estimated_cost_usd', case when t.requests is null then 0 else t.estimated_cost_usd end,
          'unknown_cost_requests', coalesce(t.unknown_cost_requests, 0)) order by d.day desc)
        from generate_series(c.first_day::timestamp, c.last_day::timestamp, interval '1 day') d(day)
        left join totals t on t.day = d.day::date
      ), '[]'::jsonb) as days from coverage c
    `);
    if (!rows[0]) return base;
    return { ...base, status: "available", tracking_started_at: new Date(rows[0].tracking_started_at).toISOString(), days: rows[0].days };
  } catch { return base; }
}
