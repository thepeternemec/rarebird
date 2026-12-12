import { createHash } from "node:crypto";
import { z } from "zod";
import { AttentionAssessmentSchema, type AttentionAssessment } from "@rarebird/contracts";
import { VercelObjectStore, readMemory, type ObjectStore } from "./blob-memory.js";
import { NewsError } from "./env.js";
import { RETENTION_MS, iso } from "./memory.js";

export const DiscoveryShareRequest = z.object({ beat_id: z.string().regex(/^b_[0-9a-f]{12}$/), assessment_id: z.string().min(1).max(200), evaluated_at: z.string().datetime() }).strict();
const SharedSchema = z.object({ id: z.string().regex(/^[0-9a-f]{32}$/), assessment: AttentionAssessmentSchema, retained_until: z.string().datetime() }).strict();
export type SharedDiscovery = { id: string; assessment: AttentionAssessment; retained_until: string };
export async function createDiscoveryShare(raw: unknown, store: ObjectStore = new VercelObjectStore(), reader = readMemory, now = Date.now()): Promise<SharedDiscovery> {
  const input = DiscoveryShareRequest.parse(raw), memory = await reader();
  const original = memory.assessments.find(a => a.beat_id === input.beat_id && a.id === input.assessment_id && a.evaluated_at === input.evaluated_at);
  if (!original || Date.parse(original.expires_at) <= now || Date.parse(original.evaluated_at) > now) throw new NewsError("finding_changed", "Refresh the feed and share a current finding.", 409);
  const assessment = AttentionAssessmentSchema.parse(original), retained = Math.min(Date.parse(assessment.evaluated_at) + RETENTION_MS, ...assessment.news.map(n => Date.parse(n.published_at) + RETENTION_MS));
  if (retained <= now) throw new NewsError("finding_expired", "This finding is outside the 12-hour memory.", 410);
  const record = JSON.stringify(assessment), id = createHash("sha256").update(record).digest("hex").slice(0, 32);
  if (Buffer.byteLength(record) > 48000) throw new NewsError("finding_too_large", "Share the current asset view instead.", 422);
  const shared = { id, assessment, retained_until: iso(retained) }, path = `rarebird/v1/shares/${id}.json`;
  // An explicit user write; re-sharing never extends the original finding's retention.
  try { await store.write(path, JSON.stringify(shared), null, 1); }
  catch { const existing = await store.read(path); if (!existing || JSON.parse(existing.text).id !== id) throw new NewsError("share_unavailable", "Could not prepare this finding.", 503); }
  return shared;
}
export async function readSharedDiscovery(id: string, store: ObjectStore = new VercelObjectStore(), now = Date.now()): Promise<SharedDiscovery | null> {
  if (!/^[0-9a-f]{32}$/.test(id)) return null;
  try {
    const row = await store.read(`rarebird/v1/shares/${id}.json`); if (!row) return null;
    const shared = SharedSchema.parse(JSON.parse(row.text));
    return shared.id === id && Date.parse(shared.retained_until) > now && Date.parse(shared.assessment.evaluated_at) <= now && Date.parse(shared.assessment.evaluated_at) > now - RETENTION_MS ? shared : null;
  } catch { return null; }
}
