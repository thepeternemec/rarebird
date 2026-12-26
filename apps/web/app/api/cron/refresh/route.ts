import deploymentMode from "../../../../../../deployment-mode.json";
import { cronDenial } from "../auth";
import { runRefresh, storageFailure } from "@rarebird/api";
export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 180;
export async function GET(request: Request) {
  const denied = cronDenial(request);
  if (denied) return denied;
  const headers = { "Cache-Control": "no-store" };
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
