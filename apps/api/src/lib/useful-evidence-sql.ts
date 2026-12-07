import type { db } from "./news.js";
import { USEFUL_IDENTITY, USEFUL_RELEVANCE, USEFUL_MATERIALITY } from "./useful-evidence.js";

/** A stable representative across pages: earliest accepted source, exact headline or saved duplicate judgment. */
export function usefulReportSql(sql: ReturnType<typeof db>, alias: "r" | "ur", beatId?: string) {
  const id = alias === "r" ? sql`r.report_id` : sql`ur.report_id`;
  const sourceId = alias === "r" ? sql`r.source_news_id` : sql`ur.source_news_id`;
  const title = alias === "r" ? sql`r.title` : sql`ur.title`;
  const published = alias === "r" ? sql`r.published_at` : sql`ur.published_at`;
  return sql`${published} between now()-interval '24 hours' and now()
    and exists(select 1 from event_flow_jobs accepted where accepted.left_report_id=${id} and accepted.kind='mapping'
      and (${beatId ?? null}::text is null or accepted.beat_id=${beatId ?? null})
      and accepted.status='scored' and accepted.p1>=${USEFUL_IDENTITY} and accepted.p2>=${USEFUL_RELEVANCE} and accepted.materiality_probability>=${USEFUL_MATERIALITY}
      and not exists(select 1 from event_flow_reports earlier join event_flow_jobs ej on ej.left_report_id=earlier.report_id
        where ej.kind='mapping' and ej.beat_id=accepted.beat_id and ej.status='scored'
          and ej.p1>=${USEFUL_IDENTITY} and ej.p2>=${USEFUL_RELEVANCE} and ej.materiality_probability>=${USEFUL_MATERIALITY}
          and earlier.published_at between now()-interval '24 hours' and now() and earlier.source_news_id<${sourceId}
          and (lower(regexp_replace(trim(earlier.title),'[[:space:]]+',' ','g'))=lower(regexp_replace(trim(${title}),'[[:space:]]+',' ','g'))
            or exists(select 1 from event_flow_jobs pair where pair.kind='pair' and pair.status='scored' and pair.p2>=0.9
              and ((pair.left_report_id=earlier.report_id and pair.right_report_id=${id})
                or (pair.right_report_id=earlier.report_id and pair.left_report_id=${id}))))))`;
}
