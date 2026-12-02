import { timingSafeEqual } from "node:crypto";
import { runOfficialEvidence } from "@rarebird/api";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 90;

/** Only the authenticated scheduler can create model work or mutate event memory. */
export async function GET(request: Request) {
  const secret = process.env.CRON_SECRET;
  if (!secret) return Response.json({ error: "intelligence_monitor_not_configured" }, { status: 503 });
  const actual = Buffer.from(request.headers.get("authorization") ?? "");
  const expected = Buffer.from(`Bearer ${secret}`);
  if (actual.length !== expected.length || !timingSafeEqual(actual, expected)) return Response.json({ error: "unauthorized" }, { status: 401 });
  try {
    const official = await runOfficialEvidence().catch(() => ({ status: "worker_unavailable" }));
    return Response.json({ ok: true, model_generation: "retired", official }, { headers: { "Cache-Control": "no-store" } });
  } catch {
    return Response.json({ error: "intelligence_worker_unavailable" }, { status: 503 });
  }
}
