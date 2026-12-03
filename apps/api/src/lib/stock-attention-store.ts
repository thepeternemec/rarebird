import { StockAttentionQuerySchema, type StockAttentionResponse } from "@rarebird/contracts";
import { db, NewsError } from "./news.js";
import { ATTENTION_MAPPING_LIMIT, attentionAssetIds, aggregateStockAttention, ATTENTION_WINDOW_MS,
  type AttentionMapping, type AttentionPair } from "./stock-attention.js";

const iso = (value: unknown): string | null => value == null ? null : (value instanceof Date ? value : new Date(String(value))).toISOString();
const PAIR_LIMIT = 100_000;

/** Reads retained rows directly, including reports not yet materialized as events. Never invokes inference. */
export async function readStockAttention(raw: unknown, sqlOverride?: ReturnType<typeof db>, now = Date.now()): Promise<StockAttentionResponse> {
  const query = StockAttentionQuerySchema.safeParse(raw);
  if (!query.success) throw new NewsError("invalid_request", "Use asset (equity or crypto) and limit (1–50). Optional window_hours is 4–24; the default remains 4 for compatibility.", 400);
  const base = aggregateStockAttention([], [], { feed_rows: 0, feed_rows_ahead_of_cursor: 0, pending_comparisons: 0, failed_comparisons: 0, worker_status: "unavailable", worker_last_success_at: null, truncated: false }, now, query.data.limit, query.data.asset, query.data.window_hours ?? 4);
  try {
    const sql = sqlOverride ?? db();
    return await sql.begin("isolation level repeatable read read only", async tx => {
      await tx`set local statement_timeout='8s'`;
      const start = new Date(now - (query.data.window_hours ?? 4) * 3600000).toISOString(), end = new Date(now).toISOString();
      const ids = attentionAssetIds(query.data.asset);
      const states = await tx`select status,last_success_at,source_cursor from event_flow_state where singleton`;
      const state = states[0];
      const [feed] = await tx`select count(*)::int as rows,
        count(*) filter(where id>${String(state?.source_cursor ?? "0")}::bigint)::int as unimported
        from news_articles where beat_id=any(${tx.array(ids)}::text[]) and published_at>=${start}::timestamptz and published_at<=${end}::timestamptz`;
      const rows = await tx`select r.report_id,r.title,r.url,r.source,r.published_at,j.beat_id,j.status,j.p1,j.p2,
        j.novelty_probability,j.materiality_probability,j.positive_development_probability,j.negative_development_probability,j.model,j.request_hash,j.scored_at
        from event_flow_reports r join event_flow_jobs j on j.left_report_id=r.report_id and j.kind='mapping'
        where r.published_at>=${start}::timestamptz and r.published_at<=${end}::timestamptz
        and j.beat_id=any(${tx.array(ids)}::text[])
        order by r.published_at desc,r.report_id,j.beat_id limit ${ATTENTION_MAPPING_LIMIT + 1}`;
      const selected = rows.slice(0, ATTENTION_MAPPING_LIMIT);
      const reportIds = [...new Set(selected.map(r => String(r.report_id)))];
      const pairs = reportIds.length ? await tx`select left_report_id,right_report_id,p1,p2,status from event_flow_jobs
        where kind='pair' and left_report_id=any(${tx.array(reportIds)}::text[])
        and right_report_id=any(${tx.array(reportIds)}::text[]) order by job_id limit ${PAIR_LIMIT + 1}` : [];
      const mappings: AttentionMapping[] = selected.map(r => ({
        beat_id: r.beat_id, report_id: r.report_id, title: r.title, url: r.url, source: r.source, published_at: iso(r.published_at),
        status: r.status, p1: r.p1, p2: r.p2, novelty_probability: r.novelty_probability, materiality_probability: r.materiality_probability,
        positive_development_probability: r.positive_development_probability ?? null, negative_development_probability: r.negative_development_probability ?? null, model: r.model, request_hash: r.request_hash, scored_at: iso(r.scored_at),
      }));
      return aggregateStockAttention(mappings, pairs.slice(0, PAIR_LIMIT).filter(p => p.status === "scored") as AttentionPair[], {
        pending_comparisons: pairs.filter(p => p.status === "pending" || p.status === "running").length,
        failed_comparisons: pairs.filter(p => p.status === "failed").length,
        feed_rows: feed?.rows ?? 0, feed_rows_ahead_of_cursor: feed?.unimported ?? 0, worker_status: state?.status ?? "unavailable",
        worker_last_success_at: iso(state?.last_success_at), truncated: rows.length > ATTENTION_MAPPING_LIMIT || pairs.length > PAIR_LIMIT,
      }, now, query.data.limit, query.data.asset, query.data.window_hours ?? 4);
    }) as unknown as StockAttentionResponse;
  } catch {
    return { ...base, status: "unavailable", limitations: [...base.limitations, "Storage could not be read; zero coverage counts mean unavailable, not a quiet market."] };
  }
}
