import { get, put, del, BlobPreconditionFailedError } from "@vercel/blob";
import { randomUUID } from "node:crypto";
import { z } from "zod";
import { getCache } from "@vercel/functions";
import { MemorySchema, emptyMemory, pruneMemory, fitMemory, MAX_SNAPSHOT_BYTES, REFRESH_MS, iso, type Memory } from "./memory.js";

const CONTROL = "rarebird/v1/control.json";
const CURRENT = "rarebird/v1/current.json";
const PointerSchema = z.object({ version: z.literal(1), bucket: z.number(), path: z.string(), last_success_at: z.string() }).strict();
const ControlSchema = z.object({ version: z.literal(1), bucket: z.number(), lease: z.object({ owner: z.string(), until: z.number() }).nullable(),
  snapshot: z.string().nullable(), published_bucket: z.number().default(-1), last_success_at: z.string().nullable(),
  attempts: z.array(z.object({ hash: z.string(), id: z.string(), jobs: z.array(z.string()).max(32), at: z.number(), questions: z.number(), status: z.enum(["pending", "succeeded", "failed"]) })).max(1000) });
export type Control = z.infer<typeof ControlSchema>;
export interface ObjectStore {
  read(path: string): Promise<{ text: string; etag: string } | null>;
  write(path: string, text: string, expected: string | null, days: number): Promise<string>;
  remove(path: string): Promise<void>;
}
/** No retries of writes: an ambiguous response is resolved by the next consistent read. */
export class VercelObjectStore implements ObjectStore {
  constructor(private sdk: { get: typeof get; put: typeof put; del: typeof del } = { get, put, del }) {}
  async read(path: string) {
    // Immutable snapshots are cached by version; control/lease/receipt reads always go to consistent origin storage.
    let cache: ReturnType<typeof getCache> | null = null;
    if (path.startsWith("rarebird/v1/snapshots/") && process.env.VERCEL_ENV === "production") {
      try { cache = getCache({ namespace: "rarebird-immutable-snapshots-v1" }); } catch {}
      const entry = await cache?.get(path).catch(() => null);
      if (entry && typeof entry === "object" && "value" in entry && entry.value && typeof entry.value === "object" && "etag" in entry && typeof entry.etag === "string") return { text: JSON.stringify(entry.value), etag: entry.etag };
    }
    // Compressed private responses can carry W/ ETags that the write API rejects.
    // Ask for the original representation; never strip a weak validator into a strong one.
    // https://github.com/vercel/storage/pull/1121
    const result = await this.sdk.get(path, { access: "private", useCache: false, headers: { "Accept-Encoding": "identity" }, abortSignal: AbortSignal.timeout(8000) });
    if (!result || result.statusCode !== 200 || !result.stream) return null;
    if (result.blob.size > MAX_SNAPSHOT_BYTES) throw new Error("snapshot_too_large");
    const text = await new Response(result.stream).text();
    if (Buffer.byteLength(text) > MAX_SNAPSHOT_BYTES) throw new Error("snapshot_too_large");
    const row = { text, etag: result.blob.etag };
    if ([CONTROL, CURRENT].includes(path) && (!row.etag || row.etag.startsWith("W/"))) throw new Error("weak_storage_etag");
    // Store the parsed value: caching a JSON string inside JSON expands escaped
    // quotes and can push an otherwise bounded snapshot over the cache item limit.
    await cache?.set(path, { value: JSON.parse(text), etag: row.etag }, { ttl: 3600 }).catch(() => {});
    return row;
  }
  async write(path: string, text: string, expected: string | null, days: number) {
    const result = await this.sdk.put(path, text, { access: "private", addRandomSuffix: false, contentType: "application/json",
      allowOverwrite: expected !== null, ...(expected ? { ifMatch: expected } : {}), ttlDays: days, cacheControlMaxAge: 60,
      abortSignal: AbortSignal.timeout(8000) });
    return result.etag;
  }
  async remove(path: string) { await this.sdk.del(path, { abortSignal: AbortSignal.timeout(8000) }); }
}
export const blobConflict = (error: unknown) => error instanceof BlobPreconditionFailedError || (error instanceof Error && error.message === "conflict");
export class MemoryRepository {
  constructor(public store: ObjectStore = new VercelObjectStore(), public clock: () => number = Date.now) {}
  async control() {
    const row = await this.store.read(CONTROL);
    return { value: row ? ControlSchema.parse(JSON.parse(row.text)) : { version: 1 as const, bucket: -1, published_bucket: -1, lease: null, snapshot: null, last_success_at: null, attempts: [] }, etag: row?.etag ?? null };
  }
  async read(): Promise<Memory> {
    // Public reads never download the cost ledger. The manifest is a few hundred bytes.
    for (let attempt = 0; attempt < 2; attempt++) {
      const pointer = await this.store.read(CURRENT);
      if (!pointer) return emptyMemory();
      const value = PointerSchema.parse(JSON.parse(pointer.text));
      const row = await this.store.read(value.path);
      if (row) return pruneMemory(MemorySchema.parse(JSON.parse(row.text)), this.clock());
      if (Date.parse(value.last_success_at) <= this.clock() - 12 * 3600_000) return emptyMemory();
    }
    throw new Error("snapshot_unavailable");
  }
  async workingRead(): Promise<Memory> {
    const { value } = await this.control();
    if (!value.snapshot) return emptyMemory();
    const row = await this.store.read(value.snapshot);
    if (row) return pruneMemory(MemorySchema.parse(JSON.parse(row.text)), this.clock());
    if (Date.parse(value.last_success_at ?? "") <= this.clock() - 12 * 3600_000) return emptyMemory();
    throw new Error("snapshot_unavailable");
  }
  async publishPointer(path: string, bucket: number, last_success_at: string) {
    for (let attempt = 0; attempt < 2; attempt++) {
      const old = await this.store.read(CURRENT), current = old ? PointerSchema.parse(JSON.parse(old.text)) : null;
      if (current && current.bucket >= bucket) return;
      try { await this.store.write(CURRENT, JSON.stringify({ version: 1, bucket, path, last_success_at }), old?.etag ?? null, 1); return; }
      catch (error) {
        const check = await this.store.read(CURRENT).catch(() => null);
        if (check && PointerSchema.parse(JSON.parse(check.text)).bucket >= bucket) return;
        if (!blobConflict(error) || attempt === 1) throw error;
      }
    }
  }
  async repairPublicPointer() {
    const { value } = await this.control();
    if (value.snapshot && value.last_success_at) await this.publishPointer(value.snapshot, value.published_bucket, value.last_success_at);
  }
  async acquire(): Promise<MemoryLease | null> {
    const now = this.clock(), current = await this.control(), value = current.value;
    const bucket = Math.floor(now / REFRESH_MS);
    if (value.bucket >= bucket || value.lease && value.lease.until > now) return null;
    const next: Control = { ...value, bucket, lease: { owner: randomUUID(), until: now + 240_000 },
      // Small cost receipts only; no source text or historical prices in the control document.
      attempts: value.attempts.filter(a => a.at >= Date.UTC(new Date(now).getUTCFullYear(), new Date(now).getUTCMonth(), new Date(now).getUTCDate()) - 86400_000) };
    try { await this.store.write(CONTROL, JSON.stringify(next), current.etag, 2); return new MemoryLease(this, next.lease!.owner); }
    catch (error) {
      // Creation conflicts and lost acknowledgments are resolved by state, not by resending a write.
      const observed = await this.control().catch(() => null);
      console.warn("Snapshot acquisition failed", { failure: storageFailure(error), bucket, observed_bucket: observed?.value.bucket ?? null, etag_changed: observed?.etag !== current.etag });
      if (blobConflict(error) || observed && observed.value.bucket >= bucket) return null;
      throw error;
    }
  }
}
export class MemoryLease {
  constructor(private repo: MemoryRepository, private owner: string) {}
  private async owned() {
    const current = await this.repo.control();
    if (current.value.lease?.owner !== this.owner || current.value.lease.until <= this.repo.clock()) throw new Error("lease_lost");
    return current;
  }
  async reserve(hash: string, id: string, questions: number, dailyQuestionCap: number, dailyCallCap: number, jobs: string[]) {
    const current = await this.owned(), now = this.repo.clock(), today = iso(now).slice(0, 10);
    const attempts = current.value.attempts, daily = attempts.filter(a => iso(a.at).startsWith(today));
    // A crash/timeout may have been charged. Never automatically retry its exact request, including in another batch.
    if (attempts.some(a => a.hash === hash || a.jobs.some(job => jobs.includes(job))) || daily.length >= dailyCallCap || daily.reduce((n, a) => n + a.questions, 0) + questions > dailyQuestionCap || attempts.length >= 1000)
      throw new Error("evaluation_budget_or_duplicate");
    await this.repo.store.write(CONTROL, JSON.stringify({ ...current.value, attempts: [...attempts, { hash, id, jobs, at: now, questions, status: "pending" }] }), current.etag, 2);
  }
  async complete(id: string, status: "succeeded" | "failed") {
    try {
      const current = await this.owned();
      await this.repo.store.write(CONTROL, JSON.stringify({ ...current.value, attempts: current.value.attempts.map(a => a.id === id ? { ...a, status } : a) }), current.etag, 2);
    } catch (error) {
      console.warn("Snapshot receipt completion failed", storageFailure(error));
      throw error;
    }
  }
  async publish(memory: Memory) {
    const current = await this.owned(), parsed = MemorySchema.parse(fitMemory(memory, this.repo.clock())), text = JSON.stringify(parsed);
    if (!parsed.generated_at || Date.parse(parsed.generated_at) > this.repo.clock()) throw new Error("invalid_snapshot_clock");
    if (Buffer.byteLength(text) > MAX_SNAPSHOT_BYTES) throw new Error("snapshot_too_large");
    const path = `rarebird/v1/snapshots/${this.owner}.json`;
    await this.repo.store.write(path, text, null, 1);
    try {
      // Recheck ownership after upload. The conditional pointer write fences a timed-out worker.
      const latest = await this.owned();
      await this.repo.store.write(CONTROL, JSON.stringify({ ...latest.value, snapshot: path, published_bucket: latest.value.bucket, last_success_at: parsed.generated_at, lease: null }), latest.etag, 2);
    } catch (error) {
      // Publication can have succeeded despite a network error. Do not delete the live snapshot.
      const check = await this.repo.control().catch(() => null);
      if (check?.value.snapshot !== path) {
        // Unknown publication outcome: leave the provisional file for TTL cleanup.
        // Deleting it after a failed status read could delete the committed snapshot.
        if (check) await this.repo.store.remove(path).catch(() => {});
        throw error;
      }
    }
    // A separate monotonic, conditional manifest keeps paid-call bookkeeping out of all public read traffic.
    await this.repo.publishPointer(path, current.value.bucket, parsed.generated_at!);
    if (current.value.snapshot && current.value.snapshot !== path) await this.repo.store.remove(current.value.snapshot).catch(() => {});
    return parsed;
  }
}

/** Fixed diagnostics only: never serialize source data, URLs, credentials or provider responses. */
export function storageFailure(error: unknown): string {
  if (error instanceof z.ZodError) return "invalid_control_shape:" + error.issues.map(i => i.path.join(".")).slice(0, 3).join(",");
  if (blobConflict(error)) return "conditional_write_conflict";
  if (error instanceof Error && ["lease_lost", "weak_storage_etag", "snapshot_too_large", "snapshot_unavailable", "invalid_snapshot_clock", "invalid_pipeline_budget"].includes(error.message)) return error.message;
  const name = error instanceof Error ? error.constructor.name : "Unknown";
  return /^[A-Za-z]{1,60}Error$/.test(name) ? name : "storage_error";
}

let cached: { until: number; task: Promise<Memory> } | undefined;
/** Read coalescing is an optimization, never a lock, ledger or source of truth. */
export async function readMemory(): Promise<Memory> {
  const now = Date.now();
  if (!cached || cached.until <= now) {
    const task = (async () => {
      // Regional read-through cache. Eviction or cache failure only costs a Blob read; it cannot start a collector.
      let regional: ReturnType<typeof getCache> | null = null;
      try { if (process.env.VERCEL_ENV === "production") regional = getCache({ namespace: "rarebird-snapshots-v1" }); } catch { /* Blob remains authoritative. */ }
      const entry = await regional?.get("memory").catch(() => null);
      if (entry) { const parsed = MemorySchema.safeParse(entry); if (parsed.success) return parsed.data; }
      const memory = await new MemoryRepository().read();
      if (memory.generated_at) await regional?.set("memory", memory, { ttl: 30 }).catch(() => {});
      return memory;
    })();
    cached = { until: now + 30_000, task };
    task.catch(() => { if (cached?.task === task) cached = undefined; });
  }
  return pruneMemory(await cached.task, Date.now());
}
