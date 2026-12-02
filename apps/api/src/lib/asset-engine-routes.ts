import { Hono } from "hono";
import { bodyLimit } from "hono/body-limit";
import { ASSET_ENGINE_VERSION, DEFAULT_ASSET_THRESHOLDS, AssetEngineRequestSchema } from "@rarebird/contracts";
import { NewsError } from "./news.js";
import { inspectAssetFeed, evaluateAssetFeed, reserveAssetEvaluation } from "./asset-engine.js";
import { typesafeConfigured, TYPESAFE_MODEL } from "./typesafe.js";

export const assetEngineRoutes = new Hono();
assetEngineRoutes.onError((error, c) => {
  c.header("Cache-Control", "no-store");
  if (error instanceof NewsError) return c.json({ error: { code: error.code, message: error.message } }, error.status as 400 | 404 | 429 | 502 | 503);
  return c.json({ error: { code: "engine_unavailable", message: "The asset engine is temporarily unavailable." } }, 503);
});
assetEngineRoutes.get("/asset-engine", c => {
  c.header("Cache-Control", "no-store");
  return c.json({ engine: "TypeSafe Jev", version: ASSET_ENGINE_VERSION,
  configured: typesafeConfigured(), default_model: TYPESAFE_MODEL, purpose: "headline_asset_identity_and_relevance",
  maximum_headlines_per_request: 50, default_thresholds: DEFAULT_ASSET_THRESHOLDS,
  inspect: "GET /v2/asset-engine/feed?beat_id=", evaluate: "POST /v2/asset-engine", forecasts: false });
});
assetEngineRoutes.get("/asset-engine/feed", async c => {
  c.header("Cache-Control", "no-store");
  const raw = { beat_id: c.req.query("beat_id"), ...(c.req.query("limit") ? { limit: Number(c.req.query("limit")) } : {}),
    ...(c.req.query("before_id") ? { before_id: c.req.query("before_id") } : {}) };
  return c.json(await inspectAssetFeed(raw));
});
assetEngineRoutes.post("/asset-engine", bodyLimit({ maxSize: 4096, onError: c => {
  c.header("Cache-Control", "no-store");
  return c.json({ error: { code: "request_too_large", message: "Engine requests must fit within 4 KiB." } }, 413);
} }), async c => {
  c.header("Cache-Control", "no-store");
  let raw: unknown;
  try { raw = await c.req.json(); } catch { throw new NewsError("invalid_request", "Expected a JSON asset-engine request.", 400); }
  const parsed = AssetEngineRequestSchema.safeParse(raw);
  if (!parsed.success) throw new NewsError("invalid_request", "Choose an exact asset ID and valid batch size and thresholds.", 400);
  const address = c.req.header("x-forwarded-for")?.split(",")[0]?.trim() || c.req.header("x-real-ip") || "unknown";
  return c.json(await evaluateAssetFeed(parsed.data, { reserve: () => reserveAssetEvaluation(address) }));
});
