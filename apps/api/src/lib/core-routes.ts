import { Hono } from "hono";
import { z } from "zod";
import { CORE_ROUTES } from "@rarebird/contracts";
import { callCoreTool } from "./core-tools.js";
import { NewsError } from "./news.js";

export const coreRoutes = new Hono();
coreRoutes.onError((error, c) => {
  c.header("Cache-Control", "no-store");
  if (error instanceof NewsError) return c.json({ error: { code: error.code, message: error.message } }, error.status as 400);
  if (error instanceof z.ZodError) return c.json({ error: { code: "invalid_request", message: "Check the operation's fields, bounds and cursor mode." } }, 400);
  return c.json({ error: { code: "service_unavailable", message: "The requested evidence is unavailable. Try again shortly." } }, 503);
});
for (const route of CORE_ROUTES) coreRoutes.on(route.method, route.path.slice(3), async c => {
  c.header("Cache-Control", "no-store");
  let input: unknown = c.req.query();
  if (route.method === "POST") {
    if (Number(c.req.header("content-length") ?? 0) > 16384) throw new NewsError("invalid_request", "Request too large.", 413);
    const body = await c.req.text();
    if (new TextEncoder().encode(body).length > 16384) throw new NewsError("invalid_request", "Request too large.", 413);
    try { input = JSON.parse(body); } catch { throw new NewsError("invalid_request", "Expected a JSON research request.", 400); }
  }
  return c.json(await callCoreTool(route.tool, input, c.req.header("x-vercel-oidc-token")));
});
