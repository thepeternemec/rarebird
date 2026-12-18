import { NextResponse } from "next/server";
import { z } from "zod";
import { AttentionAssessmentFeedResponseSchema, type AttentionAssessmentFeedResponse } from "@rarebird/contracts/attention-assessment";
import { openPrediction, requireOpeningGatewayCredits, type OpeningSubject } from "@rarebird/api";
import { buildOpeningFeed, openingCandidateById } from "@/lib/prediction-openings";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 60;

const requestSchema = z.object({ id: z.string().trim().min(1).max(220) }).strict();

/** Internal, no-token reads of the same public snapshots shown in the feed. */
async function snapshotSources(origin: string) {
  const request = (path: string) => fetch(origin + path, {
    cache: "no-store", headers: { Accept: "application/json" }, signal: AbortSignal.timeout(8000),
  });
  const [attentionResponse, marketsResponse] = await Promise.all([
    request("/api/public/snapshots/attention?limit=50").catch(() => null),
    request("/api/markets?include=hyperliquid").catch(() => null),
  ]);
  let attention: AttentionAssessmentFeedResponse | null = null, markets: unknown = null;
  if (attentionResponse?.ok) {
    const parsed = AttentionAssessmentFeedResponseSchema.safeParse(await attentionResponse.json().catch(() => null));
    if (parsed.success) attention = parsed.data;
  }
  if (marketsResponse?.ok) markets = await marketsResponse.json().catch(() => null);
  return { attention, markets };
}

function errorResponse(error: unknown) {
  const candidate = error && typeof error === "object" ? error as { code?: unknown; status?: unknown } : {};
  const code = typeof candidate.code === "string" && /^opening_|^typesafe_/.test(candidate.code) ? candidate.code : "opening_unavailable";
  const status = typeof candidate.status === "number" && candidate.status >= 400 && candidate.status < 600 ? candidate.status : 503;
  return NextResponse.json({ error: code }, { status, headers: { "Cache-Control": "no-store" } });
}

/**
 * An explicit user action, not a page read. One request = one daily quota unit
 * = one Jev 1.16 typed evidence judgment followed by one GPT-6.3 Astra brief.
 */
export async function POST(request: Request) {
  if (process.env.RAREBIRD_PREDICTION_OPEN_ENABLED !== "true") {
    return NextResponse.json({ error: "opening_disabled" }, { status: 503 });
  }
  let body: unknown;
  try {
    const raw = await request.text();
    if (Buffer.byteLength(raw) > 4096) return NextResponse.json({ error: "invalid_request" }, { status: 400 });
    body = JSON.parse(raw);
  } catch { return NextResponse.json({ error: "invalid_request" }, { status: 400 }); }
  const parsed = requestSchema.safeParse(body);
  if (!parsed.success) return NextResponse.json({ error: "invalid_request" }, { status: 400 });
  const gatewayToken = request.headers.get("x-vercel-oidc-token")?.trim()
    || process.env.AI_GATEWAY_API_KEY?.trim() || process.env.VERCEL_OIDC_TOKEN?.trim();
  try {
    let gatewayCreditUnavailable = !gatewayToken;
    if (gatewayToken) {
      try { await requireOpeningGatewayCredits(gatewayToken); }
      catch (error) {
        const code = error && typeof error === "object" && "code" in error ? error.code : null;
        if (code === "opening_gateway_credit_required") gatewayCreditUnavailable = true;
        else throw error;
      }
    }
    const sources = await snapshotSources(new URL(request.url).origin);
    const feed = buildOpeningFeed(sources.attention, sources.markets, Date.now());
    const candidate = openingCandidateById(feed, parsed.data.id);
    if (!candidate) return NextResponse.json({ error: "opening_not_found" }, { status: 409 });
    const result = await openPrediction(candidate as OpeningSubject, { gatewayToken, gatewayCreditUnavailable });
    return NextResponse.json(result, { headers: { "Cache-Control": "no-store" } });
  } catch (error) {
    return errorResponse(error);
  }
}
