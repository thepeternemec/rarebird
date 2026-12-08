import { createHash } from "node:crypto";
import { z } from "zod";
import { db, hasDatabaseEnv, type Sql } from "@rarebird/db";
import { AttentionAssessmentSchema, type AttentionAssessment } from "@rarebird/contracts";
import { readAttentionAssessments } from "./attention-assessment-store.js";
import { NewsError } from "./news.js";

export const SHARE_RETENTION_MS = 7 * 86400_000;
export const DiscoveryShareRequest = z.object({ beat_id: z.string().regex(/^b_[0-9a-f]{12}$/), assessment_id: z.string().min(1).max(200), evaluated_at: z.string().datetime() }).strict();
export const shareIdValid = (id: string) => /^[0-9a-f]{32}$/.test(id);
export type SharedDiscovery = { id: string; assessment: AttentionAssessment; retained_until: string };
const decode = (record: unknown) => typeof record === "string" ? JSON.parse(record) : record;

/** A browser may select an assessment, never supply or edit its intelligence. */
export async function createDiscoveryShare(raw: unknown, options: { sql?: Sql; now?: number; read?: typeof readAttentionAssessments } = {}): Promise<SharedDiscovery> {
  const parsed = DiscoveryShareRequest.safeParse(raw);
  if (!parsed.success) throw new NewsError("invalid_request", "Choose an exact saved finding to share.", 400);
  if (!options.sql && !hasDatabaseEnv()) throw new NewsError("unavailable", "Sharing is temporarily unavailable.", 503);
  const sql = options.sql ?? db(), now = options.now ?? Date.now();
  const feed = await (options.read ?? readAttentionAssessments)({ beat_id: parsed.data.beat_id, limit: 1 }, { sql, now });
  const row = feed.ranking.find(a => a.id === parsed.data.assessment_id && a.evaluated_at === parsed.data.evaluated_at);
  if (!row || Date.parse(row.expires_at) <= now || Date.parse(row.evaluated_at) > now || Date.parse(row.evaluated_at) <= now - SHARE_RETENTION_MS)
    throw new NewsError("finding_changed", "This finding has changed or expired. Refresh the feed and share the latest assessment.", 409);
  // Strip unknown fields; snapshot the same explanation published by the canonical reader.
  const { discovery_priority: _displayPriority, ...original } = row;
  const assessment = AttentionAssessmentSchema.parse(original), record = JSON.stringify(assessment);
  if (Buffer.byteLength(record) > 48000) throw new NewsError("finding_too_large", "This finding cannot be shared as a snapshot. Share its current asset view instead.", 422);
  const id = createHash("sha256").update(record).digest("hex").slice(0, 32);
  await sql.unsafe(`insert into public.rarebird_discovery_shares(id,assessed_at,record) values($1,$2,$3::jsonb) on conflict(id) do nothing`, [id, assessment.evaluated_at, JSON.parse(record)]);
  return { id, assessment, retained_until: new Date(Date.parse(assessment.evaluated_at) + SHARE_RETENTION_MS).toISOString() };
}

/** One indexed read. No collection, inference, DDL, view counters or retention extension. */
export async function readSharedDiscovery(id: string, options: { sql?: Sql; now?: number } = {}): Promise<SharedDiscovery | null> {
  if (!shareIdValid(id) || !options.sql && !hasDatabaseEnv()) return null;
  const now = options.now ?? Date.now(), sql = options.sql ?? db();
  const rows = await sql.unsafe<Array<{ record: unknown }>>(`select record from public.rarebird_discovery_shares where id=$1 and assessed_at>to_timestamp($2) and assessed_at<=to_timestamp($3)`, [id, (now - SHARE_RETENTION_MS) / 1000, now / 1000]);
  if (!rows[0]) return null;
  const parsed = AttentionAssessmentSchema.safeParse(decode(rows[0].record));
  if (!parsed.success) return null;
  return { id, assessment: parsed.data, retained_until: new Date(Date.parse(parsed.data.evaluated_at) + SHARE_RETENTION_MS).toISOString() };
}
