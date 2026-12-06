/** Hourly, authenticated seven-day cleanup of feed, model and market history. */
import { timingSafeEqual } from 'node:crypto';
import { db, env, hasDatabaseEnv, pruneHistory } from '@rarebird/db';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';
export const maxDuration = 60;
const BUDGET_MS = 40_000;

export async function GET(request: Request) {
  const headers = { 'Cache-Control': 'no-store' };
  const secret = process.env.CRON_SECRET || env('RAREBIRD_CRON_SECRET');
  if (!secret) return Response.json({ error: 'retention_not_configured' }, { status: 503, headers });
  const actual = Buffer.from(request.headers.get('authorization') ?? '');
  const expected = Buffer.from('Bearer ' + secret);
  if (actual.length !== expected.length || !timingSafeEqual(actual, expected))
    return Response.json({ error: 'unauthorized' }, { status: 401, headers });
  if (!hasDatabaseEnv()) return Response.json({ error: 'database_not_configured' }, { status: 503, headers });
  const started = Date.now(), counts: Record<string, number> = {};
  let batches = 0, complete = false, event_graph_busy = false;
  try {
    const sql = db();
    while (Date.now() - started < BUDGET_MS) {
      const result = await sql.begin(async tx => {
        await tx`set local lock_timeout='2s'`;
        await tx`set local statement_timeout='5s'`;
        return pruneHistory(tx as unknown as ReturnType<typeof db>);
      });
      batches++;
      for (const [table, removed] of Object.entries(result.counts)) counts[table] = (counts[table] ?? 0) + removed;
      complete = result.complete;
      event_graph_busy = Boolean(result.event_graph_busy || result.busy);
      // Do not spin while the scorer owns its lease or another cleanup is active.
      if (complete || Object.values(result.counts).every(n => n === 0)) break;
    }
    return Response.json({ ok: true, retention_days: 7, complete, event_graph_busy, batches, counts }, { headers });
  } catch {
    return Response.json({ ok: false, error: 'retention_unavailable', batches, counts }, { status: 503, headers });
  }
}
