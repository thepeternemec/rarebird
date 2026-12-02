import { timingSafeEqual } from "node:crypto";
import { runEventScoring } from "@rarebird/api";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 55;

/** Authentication alone never enables spending: a TypeSafe key is required, and no daily limit is imposed unless an operator configures one. */
export async function GET(request: Request) {
  const headers = { "Cache-Control": "no-store" };
  const secret = process.env.CRON_SECRET;
  if (!secret) return Response.json({ error: "event_scoring_not_configured" }, { status: 503, headers });
  const actual = Buffer.from(request.headers.get("authorization") ?? "");
  const expected = Buffer.from("Bearer " + secret);
  if (actual.length !== expected.length || !timingSafeEqual(actual, expected)) return Response.json({ error: "unauthorized" }, { status: 401, headers });
  try {
    const result = await runEventScoring();
    return Response.json(result, { status: result.status === "failed" ? 503 : 200, headers });
  } catch {
    return Response.json({ error: "event_scoring_unavailable" }, { status: 503, headers });
  }
}
