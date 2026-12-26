import deploymentMode from "../../../../../../deployment-mode.json";
import { minuteOddsEnabled, readMinuteOdds } from "@rarebird/api";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

// Polls read a shared, small projection. No exchange fetches or full feed reads.
export async function GET() {
  const unavailable = () => Response.json({ error: "crypto_odds_unavailable" },
    { status: 503, headers: { "Cache-Control": "no-store" } });
  if (!minuteOddsEnabled(deploymentMode)) return unavailable();
  const saved = await readMinuteOdds().catch(() => null);
  if (!saved) return unavailable();
  const now = Date.now();
  const until = Math.min(...saved.crypto.map(q => Date.parse(q.valid_until)));
  if (now >= until) return unavailable();
  // During publication we may still see the previous minute. Never pin that response
  // in the CDN while the new quotes are arriving.
  const nextMinute = (Math.floor(Date.parse(saved.generated_at) / 60_000) + 1) * 60_000;
  const ttl = Math.floor(Math.min(until - now, nextMinute - now, 15_000) / 1000);
  return Response.json(saved, { headers: {
    "Cache-Control": ttl > 0 ? `public, max-age=0, s-maxage=${ttl}, must-revalidate` : "no-store",
  } });
}
