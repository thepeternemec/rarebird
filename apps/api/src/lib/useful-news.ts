import { evidenceIdentitySupported } from "@rarebird/contracts";
import { boundedPage, db, freshness, NewsError, readCursor, signCursor, topicById, WATCH_LIMIT, renderBrief, type Watch } from "./news.js";
import { clusterStories, storyView } from "./cluster.js";
import { USEFUL_IDENTITY, USEFUL_RELEVANCE, USEFUL_MATERIALITY, USEFUL_WINDOW_HOURS } from "./useful-evidence.js";

type Sql = ReturnType<typeof db>;
const iso = (value: unknown) => value instanceof Date ? value.toISOString() : value == null ? null : new Date(String(value)).toISOString();

/** MCP evidence reads use completion order so a previously collected report can arrive when scoring finishes. */
export async function usefulNewsPage(beatId: string, cursor?: string, sqlOverride?: Sql, history = false) {
  const asset = topicById(beatId);
  const after = cursor ? await readCursor(cursor, beatId, history ? "evidence_history" : "evidence_changes") : null;
  const sql = sqlOverride ?? db();
  const since = new Date(Date.now() - USEFUL_WINDOW_HOURS * 3600000).toISOString();
  // Numeric composite preserves Postgres microseconds and breaks timestamp ties by immutable source ID.
  const position = sql`(trunc(extract(epoch from j.scored_at)*1000000)*10000000000000000000::numeric+r.source_news_id)`;
  const acceptance = sql`j.status='scored' and j.p1>=${USEFUL_IDENTITY} and j.p2>=${USEFUL_RELEVANCE} and j.materiality_probability>=${USEFUL_MATERIALITY}`;
  try {
    const [rows, counts, states] = await Promise.all([
      sql`select r.*,j.p1,j.p2,j.novelty_probability,j.materiality_probability,
        j.positive_development_probability,j.negative_development_probability,j.model,j.request_hash,j.scored_at,
        ${position}::text as evidence_cursor
        from event_flow_jobs j join event_flow_reports r on r.report_id=j.left_report_id
        where j.kind='mapping' and j.beat_id=${beatId} and ${acceptance}
          and r.published_at>=${since} and r.published_at<=now()
          and (${after}::numeric is null or ${history ? sql`${position}<${after}::numeric` : sql`${position}>${after}::numeric`})
          and not exists (
            select 1 from event_flow_reports earlier join event_flow_jobs ej on ej.left_report_id=earlier.report_id
            where ej.kind='mapping' and ej.beat_id=${beatId} and ej.status='scored'
              and ej.p1>=${USEFUL_IDENTITY} and ej.p2>=${USEFUL_RELEVANCE} and ej.materiality_probability>=${USEFUL_MATERIALITY}
              and earlier.published_at>=${since} and earlier.published_at<=now() and earlier.source_news_id<r.source_news_id
              and (lower(regexp_replace(trim(earlier.title),'[[:space:]]+',' ','g'))=lower(regexp_replace(trim(r.title),'[[:space:]]+',' ','g'))
                or exists(select 1 from event_flow_jobs pair where pair.kind='pair' and pair.status='scored' and pair.p2>=0.9
                  and ((pair.left_report_id=earlier.report_id and pair.right_report_id=r.report_id)
                    or (pair.right_report_id=earlier.report_id and pair.left_report_id=r.report_id))))
          )
        order by ${position} ${after && !history ? sql`asc` : sql`desc`} limit 9`,
      sql`select count(*)::int as assessed_candidates,
        count(*) filter(where j.status='scored')::int as scored_candidates,
        count(*) filter(where ${acceptance})::int as eligible_candidates,
        count(*) filter(where j.status<>'scored')::int as unfinished_candidates,
        (select count(*)::int from news_articles n where n.beat_id=${beatId} and n.published_at>=${since} and n.published_at<=now()
          and not exists(select 1 from event_flow_reports er join event_flow_jobs ej on ej.left_report_id=er.report_id
            where er.source_news_id=n.id and ej.kind='mapping' and ej.beat_id=${beatId})) as unmapped_candidates
        from event_flow_jobs j join event_flow_reports r on r.report_id=j.left_report_id
        where j.kind='mapping' and j.beat_id=${beatId} and r.published_at>=${since} and r.published_at<=now()`,
      sql`select last_success_at from news_ingestion_status where beat_id=${beatId} limit 1`,
    ]);
    const entries = rows.map(r => ({
      id: String(r.source_news_id), report_id: r.report_id, beat_id: beatId, title: r.title, excerpt: "", url: r.url, source: r.source,
      published_at: iso(r.published_at)!, first_indexed_at: iso(r.first_seen_at)!,
      judgments: { identity: r.p1, relevance: r.p2, novelty: r.novelty_probability ?? null, materiality: r.materiality_probability ?? null,
        favorable: r.positive_development_probability ?? null, adverse: r.negative_development_probability ?? null,
        model: r.model, scored_at: iso(r.scored_at), request_hash: r.request_hash },
    }));
    const bounded = boundedPage(entries);
    const sequence = after && !history ? rows[bounded.items.length - 1]?.evidence_cursor ?? after : rows[0]?.evidence_cursor ?? "0";
    const stats = counts[0]!;
    const unscored = stats.unfinished_candidates + stats.unmapped_candidates;
    const last = iso(states[0]?.last_success_at);
    const feedFreshness = freshness(last, asset.freshness_slo_minutes);
    return { ...bounded, items: bounded.items.filter(item => evidenceIdentitySupported(beatId, item.title)), beat_id: beatId, cursor: await signCursor(beatId, sequence, "evidence_changes"),
      history_cursor: await signCursor(beatId, rows[bounded.items.length - 1]?.evidence_cursor ?? after ?? "0", "evidence_history"), freshness: feedFreshness,
      coverage: { status: unscored > 0 || !stats.scored_candidates || feedFreshness.status !== "fresh" ? "partial" : "ready",
        window_hours: USEFUL_WINDOW_HOURS, candidate_reports: stats.assessed_candidates + stats.unmapped_candidates,
        identity_review_withheld_on_page: bounded.items.filter(item => !evidenceIdentitySupported(beatId, item.title)).length,
        scored_reports: stats.scored_candidates, eligible_reports: stats.eligible_candidates,
        rejected_reports: stats.scored_candidates - stats.eligible_candidates, unscored_reports: unscored },
      selection: { method: "saved_typesafe_evidence", minimum_identity: USEFUL_IDENTITY, minimum_relevance: USEFUL_RELEVANCE, minimum_materiality: USEFUL_MATERIALITY,
        duplicates: "normalized_headline_or_saved_duplicate_probability_at_least_0.90" },
      limitations: ["Headline-level semantic judgments, not verified facts or price forecasts. Null scores remain unknown.",
        "Cross-market ticker collisions without entity context are withheld; cursors still advance over inspected records. Only accepted saved evidence is shown; empty or partial coverage does not mean no news. Reads never invoke inference.",
        "Changes follow scoring completion, not publication time. Refresh the baseline for a latest-day overview. Raw candidates: /api/v2/news; full judgments: /api/v2/typesafe-data."] };
  } catch (error) {
    if (error instanceof NewsError) throw error;
    console.error("usefulNewsPage failed:", error);
    throw new NewsError("service_unavailable", "Scored evidence could not be loaded. Unfiltered news cannot substitute for accepted ticker evidence.", 503);
  }
}

export async function usefulWatchMany(watches: Watch[]) {
  const results = await Promise.all(watches.slice(0, WATCH_LIMIT).map(async watch => {
    try { const page = await usefulNewsPage(watch.beat_id, watch.cursor || undefined);
      return { ...page, moved: page.items.length > 0, error: null };
    } catch (error) { const known = error instanceof NewsError ? error : null;
      return { beat_id: watch.beat_id, moved: false, items: [], cursor: null, freshness: null,
        error: { code: known?.code ?? "service_unavailable", message: known?.message ?? "This topic could not be checked." } };
    }
  }));
  return { generated_at: new Date().toISOString(), checked: results.length, moved: results.filter(r => r.moved).length, failed: results.filter(r => r.error).length, results };
}

/** Compatibility presentations inherit the same acceptance gate; they never fall back to raw candidates. */
export async function usefulNewsPresentation(beatId: string, view: "brief" | "stories" | "summary") {
  const page = await usefulNewsPage(beatId), asset = topicById(beatId);
  const common = { beat_id: beatId, ticker: asset.ticker, label: asset.label, generated_at: new Date().toISOString(),
    freshness: page.freshness, coverage: page.coverage, selection: page.selection, limitations: page.limitations,
    coverage_truncated: page.has_more };
  if (view === "stories") {
    const stories = clusterStories(page.items).map(storyView);
    return { ...common, asset: asset.asset ?? "equity", window_hours: USEFUL_WINDOW_HOURS, articles_read: page.items.length,
      grouping: "conservative-headline-v1", order: "scoring_completion", story_count: stories.length, stories_scanned: stories.length, stories };
  }
  if (view === "summary") return { ...common, coverage_truncated: page.has_more || page.items.length > 3, basis: "headlines_only", method: "extractive",
    items: page.items.slice(0, 3).map(report => ({ story_id: report.id, text: report.title, reports: [report] })) };
  const items = page.items.slice(0, 3).map(report => ({ ...report, lede: report.title }));
  return { ...common, coverage_truncated: page.has_more || page.items.length > 3, count: items.length, ranking: "saved_typesafe_evidence", articles_scanned: page.items.length,
    items, text: renderBrief(asset.label, items.map(item => ({ ...item, published_at: item.published_at!, first_indexed_at: item.first_indexed_at! }))),
    cursor: page.cursor };
}
