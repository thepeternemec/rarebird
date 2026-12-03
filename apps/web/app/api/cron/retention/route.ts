/**
 * Article retention, on a schedule.
 *
 * The API serves a 30-day window, so older rows are unreachable but were never
 * removed: `news_articles` held months of them, which is paid storage and index
 * bloat on every query. This deletes past a deliberately later cut-off (35 days)
 * in bounded chunks so one run cannot hold the function open indefinitely.
 *
 *   curl -H "Authorization: Bearer $CRON_SECRET" https://www.rarebird.network/api/cron/retention
 */
import { db, env, hasDatabaseEnv, pruneOldArticles } from "@rarebird/db";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 60;

const RETENTION_DAYS = Math.max(31, Number(env("RAREBIRD_RETENTION_DAYS") ?? 35));
const CHUNK = 20_000;
/** Leave headroom under maxDuration so the response is always written. */
const BUDGET_MS = 45_000;

export async function GET(request: Request) {
  const secret = env("RAREBIRD_CRON_SECRET");
  const isVercelCron = request.headers.get("user-agent")?.includes("vercel-cron");
  if (secret && !isVercelCron) {
    if (request.headers.get("authorization") !== `Bearer ${secret}`) {
      return Response.json({ error: "unauthorized" }, { status: 401 });
    }
  }
  if (!hasDatabaseEnv()) return Response.json({ error: "database_not_configured" }, { status: 503 });
  const startedAt = Date.now();
  let removed = 0, batches = 0, complete = false;
  try {
    const sql = db();
    // Chunked so the first run can clear a large backlog without one long lock.
    while (Date.now() - startedAt < BUDGET_MS) {
      const deleted = await pruneOldArticles(sql, RETENTION_DAYS, CHUNK);
      batches += 1;
      removed += deleted;
      if (deleted < CHUNK) { complete = true; break; }
    }
    return Response.json({ ok: true, removed, batches, complete, retention_days: RETENTION_DAYS }, { headers: { "Cache-Control": "no-store" } });
  } catch {
    // Connection strings and driver detail must not reach the caller.
    return Response.json({ ok: false, error: "retention_unavailable", removed, batches }, { status: 503 });
  }
}
