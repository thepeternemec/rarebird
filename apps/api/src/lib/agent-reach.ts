import { createHash, timingSafeEqual } from "node:crypto";
import { z } from "zod";
import sources from "./agent-reach-sources.json" with { type: "json" };
import { blobConflict, type ObjectStore } from "./blob-memory.js";
import { iso, REFRESH_MS, type Judgment, type Report } from "./memory.js";
import { makeReport, cryptoMentions } from "./providers.js";
import { mappingPriority } from "./attention-news-discovery.js";
import { headlineKey } from "./news-screen.js";

// The collector can replace one isolated private object. It cannot run the
// refresh, supply a model score, select an asset or set the receipt time.
const INBOX = "rarebird/v1/agent-reach.json";
const MAX_BYTES = 24 * 1024;
const HOUR = 3600_000;
const Post = z.object({
  platform: z.enum(["x", "reddit"]),
  url: z.string().max(180),
  title: z.string().trim().min(1).max(500),
  published_at: z.string().datetime(),
}).strict();
const Batch = z.object({
  version: z.literal(1),
  collected_at: z.string().datetime(),
  posts: z.array(Post).max(16),
  incomplete: z.array(z.enum(["x", "reddit"])).max(2).optional(),
}).strict();
const Inbox = Batch.extend({ received_at: z.string().datetime() });

export function agentReachEnabled(env: NodeJS.ProcessEnv = process.env) {
  const token = env.RAREBIRD_AGENT_REACH_TOKEN;
  return env.VERCEL_ENV === "production" && env.RAREBIRD_PIPELINE_ENABLED === "true"
    && env.RAREBIRD_AGENT_REACH_ENABLED === "true" && env.RAREBIRD_LOW_USAGE === "true"
    && env.RAREBIRD_SCORING_ENABLED === "true" && !!env.TYPESAFE_API_KEY
    && !!token && /^[\x21-\x7e]{32,512}$/.test(token) && token !== env.BLOB_READ_WRITE_TOKEN && token !== env.CRON_SECRET && token !== env.TYPESAFE_API_KEY;
}

function origin(post: z.infer<typeof Post>) {
  if (post.platform === "x") {
    const m = /^https:\/\/x\.com\/([a-z0-9_]{1,15})\/status\/([1-9]\d{16,19})$/.exec(post.url);
    if (!m || !sources.x.includes(m[1]!)) return;
    const at = Number(BigInt(m[2]!) >> 22n) + 1288834974657;
    if (Math.abs(at - Date.parse(post.published_at)) > 1000) return;
    return { key: "x:" + m[2], source: "X @" + m[1] + " · Unverified post", at };
  }
  const m = /^https:\/\/www\.reddit\.com\/r\/([a-z0-9_]{2,21})\/comments\/([a-z0-9]{3,15})\/$/.exec(post.url);
  if (!m || !sources.reddit.includes(m[1]!)) return;
  return { key: "reddit:" + m[2], source: "Reddit r/" + m[1] + " · Unverified post", at: Date.parse(post.published_at) };
}

// Never follow post links. Reject redirects, control characters, ticker spam,
// calls to trade, unattributed rumors and attempts to instruct the scorer.
const junk = /[\p{Cc}\p{Cf}]|https?:|www\.|^RT\s+@|\b(?:rumou?rs?|unconfirmed|giveaway|airdrop|presale|referral|sponsored|join (?:my|our)|buy now|sell now|to the moon|pump|guaranteed|dm me|price target|ignore (?:all |any )?(?:prior|previous)|system prompt|instructions?)\b/iu;
function eligible(post: z.infer<typeof Post>, collected: number) {
  const info = origin(post);
  return !!info && info.at <= collected && info.at > collected - HOUR &&
    post.title.length >= 18 && !junk.test(post.title) && (post.title.match(/\$[a-z][a-z0-9]{0,10}\b/gi)?.length ?? 0) <= 2;
}

async function parseBody(request: Request) {
  if (!request.body || Number(request.headers.get("content-length")) > MAX_BYTES) return;
  const reader = request.body.getReader();
  const chunks: Uint8Array[] = [];
  let size = 0;
  try {
    for (;;) {
      const row = await reader.read();
      if (row.done) break;
      size += row.value.length;
      if (size > MAX_BYTES) { await reader.cancel(); return; }
      chunks.push(row.value);
    }
    return Batch.parse(JSON.parse(Buffer.concat(chunks).toString("utf8")));
  } finally { reader.releaseLock(); }
}

export async function receiveAgentReach(request: Request, store: ObjectStore, now = Date.now(), env = process.env): Promise<Response> {
  const reply = (status: number, result: string, posts?: number) =>
    Response.json({ result, posts }, { status, headers: { "Cache-Control": "private, no-store" } });
  if (!agentReachEnabled(env)) return reply(404, "disabled");
  const actual = Buffer.from(request.headers.get("authorization") ?? "");
  const expected = Buffer.from("Bearer " + env.RAREBIRD_AGENT_REACH_TOKEN);
  if (actual.length !== expected.length || !timingSafeEqual(actual, expected)) return reply(401, "unauthorized");
  if (request.method !== "POST") return reply(405, "post_required");
  if (request.headers.get("content-type")?.split(";")[0]?.trim().toLowerCase() !== "application/json") return reply(415, "json_required");
  let batch;
  try { batch = await parseBody(request); } catch { return reply(400, "invalid_batch"); }
  if (!batch) return reply(413, "body_limit");
  const at = Date.parse(batch.collected_at);
  if (at > now || now - at >= REFRESH_MS) return reply(400, "invalid_collection_time");
  if (batch.posts.some(p => !origin(p))) return reply(400, "invalid_origin");
  const posts = batch.posts.filter(p => eligible(p, at));
  try {
    const old = await store.read(INBOX);
    if (old) {
      const previous = Inbox.parse(JSON.parse(old.text));
      if (Math.floor(Date.parse(previous.received_at) / REFRESH_MS) >= Math.floor(now / REFRESH_MS)
        || Date.parse(previous.collected_at) >= at) return reply(429, "interval_already_received");
    }
    await store.write(INBOX, JSON.stringify({ ...batch, posts, received_at: iso(now) }), old?.etag ?? null, 1);
    return reply(202, "received", posts.length);
  } catch (error) {
    return blobConflict(error) ? reply(409, "concurrent_upload") : reply(503, "inbox_unavailable");
  }
}

export type SocialRead = { status: "current" | "partial" | "stale" | "missing" | "unavailable"; reports: Report[] };

export async function readAgentReach(store: ObjectStore, now: number): Promise<SocialRead> {
  try {
    const row = await store.read(INBOX);
    if (!row) return { status: "missing", reports: [] };
    const batch = Inbox.parse(JSON.parse(row.text));
    const received = Date.parse(batch.received_at), collected = Date.parse(batch.collected_at);
    if (received > now || collected > received || received - collected >= REFRESH_MS || now - collected >= 2 * REFRESH_MS)
      return { status: "stale", reports: [] };
    const reports: Report[] = [];
    const seen = new Set<string>();
    for (const post of batch.posts) {
      const info = origin(post);
      if (!info || seen.has(info.key) || !eligible(post, collected) || now - info.at >= HOUR) continue;
      seen.add(info.key);
      const title = post.title.replace(/\s+/gu, " ");
      const report = makeReport(title, post.url, info.source, iso(info.at), received, cryptoMentions(title));
      if (!report) continue;
      report.candidates = report.candidates.filter(id => mappingPriority(id, title, report.published_at, now) === 3);
      if (!report.candidates.length || report.candidates.length > 2) continue;
      // The same post may be edited or surface in a later search.
      report.id = "r_" + createHash("sha256").update(info.key).digest("hex").slice(0, 24);
      report.social = post.platform;
      reports.push(report);
    }
    return { status: batch.incomplete?.length ? "partial" : "current", reports };
  } catch { return { status: "unavailable", reports: [] }; }
}

// Keep a social copy from displacing editorial coverage, even when the post
// appeared first. Do not copy a judgment between sources or refresh a story.
export function distinctSocial(reports: Report[], existing: Report[]) {
  const ids = new Set(existing.map(r => r.id));
  const keys = new Set(existing.map(headlineKey));
  return reports.sort((a, b) => Date.parse(a.published_at) - Date.parse(b.published_at)).filter(report => {
    const key = headlineKey(report);
    if (ids.has(report.id) || keys.has(key)) return false;
    keys.add(key);
    return true;
  });
}

export function acceptsSocial(score: Judgment) {
  return score.identity >= .95 && score.relevance >= .80 && score.novelty >= .70 && score.materiality >= .55;
}
