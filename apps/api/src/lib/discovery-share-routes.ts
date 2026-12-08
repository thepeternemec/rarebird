import { Hono } from "hono";
import { bodyLimit } from "hono/body-limit";
import { db, hasDatabaseEnv, consumeRateLimit, hashKey } from "@rarebird/db";
import { createDiscoveryShare } from "./discovery-shares.js";
import { NewsError } from "./news.js";

export const discoveryShareRoutes = new Hono();
discoveryShareRoutes.use("*", bodyLimit({ maxSize: 1024 }));
discoveryShareRoutes.post("/", async c => {
  c.header("Cache-Control", "no-store");
  const origin = c.req.header("origin");
  // Next's Node adapter can use an internal URL origin. Host remains the incoming
  // website authority; do not trust a client-supplied forwarded-host header.
  const host = c.req.header("host") ?? new URL(c.req.url).host;
  let sameOrigin = false;
  try { const parsed = new URL(origin ?? ""); sameOrigin = parsed.origin === origin && parsed.host === host && ["https:", "http:"].includes(parsed.protocol); } catch { /* Invalid/missing origins cannot write. */ }
  if (!sameOrigin) return c.json({ error: { message: "Share from the Rarebird website." } }, 403);
  if (!c.req.header("content-type")?.startsWith("application/json")) return c.json({ error: { message: "Expected JSON." } }, 415);
  if (!hasDatabaseEnv()) return c.json({ error: { message: "Sharing is temporarily unavailable." } }, 503);
  try {
    // Writes fail closed if the limiter is unavailable; public reads retain their existing policy.
    const bucket = `share:${await hashKey(c.req.header("x-forwarded-for")?.split(",")[0]?.trim() || c.req.header("x-real-ip") || "unknown")}`;
    const limit = await consumeRateLimit(db(), bucket, 10);
    if (!limit.allowed) { c.header("Retry-After", String(limit.resetSeconds)); return c.json({ error: { message: "Too many share requests. Try again shortly." } }, 429); }
    let body: unknown;
    try { body = await c.req.json(); } catch { return c.json({ error: { message: "Expected a saved finding." } }, 400); }
    const shared = await createDiscoveryShare(body);
    return c.json({ id: shared.id, path: `/discoveries/${shared.id}`, retained_until: shared.retained_until });
  } catch (error) {
    if (error instanceof NewsError) return c.json({ error: { message: error.message } }, error.status as 400);
    return c.json({ error: { message: "Could not save this finding. Try again shortly." } }, 503);
  }
});
