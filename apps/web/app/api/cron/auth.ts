import { timingSafeEqual } from "node:crypto";

export function cronDenial(request: Request) {
  const headers = { "Cache-Control": "no-store" }, secret = process.env.CRON_SECRET;
  if (!secret) return Response.json({ error: "refresh_not_configured" }, { status: 503, headers });
  const actual = Buffer.from(request.headers.get("authorization") ?? ""), expected = Buffer.from(`Bearer ${secret}`);
  if (actual.length !== expected.length || !timingSafeEqual(actual, expected)) {
    return Response.json({ error: "unauthorized" }, { status: 401, headers });
  }
}
