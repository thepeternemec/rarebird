import { timingSafeEqual } from "node:crypto";
import { runAttentionAssessments } from "@rarebird/api";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 55;

/** Same operator authorization and spend caps as headline scoring; never a public inference route. */
export async function GET(request: Request) {
  const headers = { "Cache-Control": "no-store" };
  const secret = process.env.CRON_SECRET;
  if (!secret) return Response.json({ error: "attention_not_configured" }, { status: 503, headers });
  const actual = Buffer.from(request.headers.get("authorization") ?? ""), expected = Buffer.from(`Bearer ${secret}`);
  if (actual.length !== expected.length || !timingSafeEqual(actual, expected)) return Response.json({ error: "unauthorized" }, { status: 401, headers });
  try {
    const result = await runAttentionAssessments();
    return Response.json(result, { status: result.status === "failed" ? 503 : 200, headers });
  } catch { return Response.json({ error: "attention_unavailable" }, { status: 503, headers }); }
}
