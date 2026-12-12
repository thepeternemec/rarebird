import { Hono } from "hono";
import app from "@rarebird/api";
import { servePublicSnapshot } from "../snapshot";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 60;

// Canonical adapters read the same saved snapshot; this adds only anonymous CDN caching.
const mounted = new Hono().basePath("/api").route("/", app);
export const GET = (request: Request) => servePublicSnapshot(request, forwarded => mounted.fetch(forwarded));
// Explicit no-store refusals, rather than Next-generated potentially cacheable 405s.
export const HEAD = GET;
export const POST = GET;
export const PUT = GET;
export const PATCH = GET;
export const DELETE = GET;
export const OPTIONS = GET;
