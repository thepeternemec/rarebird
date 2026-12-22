import deploymentMode from "../../../../../../deployment-mode.json";
import { timingSafeEqual } from "node:crypto";
import { runRefresh, storageFailure } from "@rarebird/api";
export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 180;
export async function GET(request: Request) {
  const headers = { "Cache-Control": "no-store" }, secret = process.env.CRON_SECRET;
  if (!secret) return Response.json({ error: "refresh_not_configured" }, { status: 503, headers });
  const actual = Buffer.from(request.headers.get("authorization") ?? ""), expected = Buffer.from(`Bearer ${secret}`);
  if (actual.length !== expected.length || !timingSafeEqual(actual, expected)) return Response.json({ error: "unauthorized" }, { status: 401, headers });
  try {
    const result = await runRefresh({ kalshi: deploymentMode.kalshi, polymarketPairs: deploymentMode.polymarketPairs, minuteCandles: deploymentMode.minuteCandles });
    console.info("Snapshot refresh", result);
    return Response.json(result, { headers });
  }
  catch (error) {
    console.error("Snapshot refresh failed", storageFailure(error));
    return Response.json({ error: "refresh_unavailable" }, { status: 503, headers });
  }
}
