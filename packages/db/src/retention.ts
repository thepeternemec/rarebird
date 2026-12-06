import type { Sql } from './client.js';

export const HISTORY_RETENTION_DAYS = 7;
export interface RetentionResult {
  retention_days: 7;
  complete: boolean;
  busy?: boolean;
  event_graph_busy?: boolean;
  cutoff?: string;
  counts: Record<string, number>;
}
/** Database function owns FK ordering and immutable-evidence expiry rules. */
export async function pruneHistory(sql: Sql, limit = 1000): Promise<RetentionResult> {
  const batch = Number.isFinite(limit) ? Math.max(1, Math.min(5000, Math.trunc(limit))) : 1000;
  const [row] = await sql`select public.rarebird_prune_history(${batch}) as result`;
  if (!row?.result || row.result.retention_days !== HISTORY_RETENTION_DAYS) throw new Error('retention_policy_unavailable');
  return row.result as RetentionResult;
}
