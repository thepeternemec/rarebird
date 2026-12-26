import deploymentMode from "../../../../../../deployment-mode.json";
import { runMinuteOdds, storageFailure } from "@rarebird/api";
import { cronDenial } from "../auth";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 30;

export async function GET(request: Request) {
  const denied = cronDenial(request);
  if (denied) return denied;
  const headers = { "Cache-Control": "no-store" };
  try {
    const result = await runMinuteOdds(deploymentMode);
    if (result.status === "unavailable") console.warn("Crypto odds refresh had no fresh paired books");
    return Response.json(result, { headers });
  } catch (error) {
    console.error("Crypto odds refresh failed", storageFailure(error));
    return Response.json({ error: "refresh_unavailable" }, { status: 503, headers });
  }
}
