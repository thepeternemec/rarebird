import { NextResponse } from "next/server";
import { z } from "zod";
import { judgeMarketNews, type MarketJudgeInput } from "@rarebird/api";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const text = (max: number) => z.string().trim().min(1).max(max);
const probability = z.number().finite().min(0).max(1);
const timestamp = text(64).refine(value => Number.isFinite(Date.parse(value)));
const sourceUrl = text(2000).url().refine(value => {
  try {
    const url = new URL(value);
    return ["http:", "https:"].includes(url.protocol) && !url.username && !url.password;
  } catch { return false; }
});
const inputSchema = z.object({
  market: z.object({
    id: text(200), question: text(500), description: z.string().max(1500).nullable().optional(), resolution_truncated: z.boolean().optional(),
    outcomes: z.array(z.object({ name: text(120), price: probability }).strict()).min(2).max(8)
      .refine(outcomes => new Set(outcomes.map(o => o.name.toLowerCase())).size === outcomes.length),
    price_change_1d: z.number().finite().min(-1).max(1).nullable().optional(),
    best_bid: probability.nullable().optional(), best_ask: probability.nullable().optional(),
    volume_24h: z.number().finite().nonnegative().nullable().optional(), end_date: timestamp.nullable().optional(),
    price_state: z.enum(["snapshot", "live", "stale", "unavailable"]).optional(),
  }).strict(),
  headlines: z.array(z.object({
    report_id: text(200).optional(), title: text(300), source: text(120), published_at: timestamp,
    url: sourceUrl.optional(), excerpt: z.string().max(1500).nullable().optional(),
    expires_at: timestamp.optional(), beat_id: text(200).optional(), ticker: text(120).optional(), label: text(300).optional(), asset: text(120).optional(),
    scores: z.object({ identity: probability, relevance: probability, novelty: probability, materiality: probability }).strict().optional(),
    model: text(200).nullable().optional(), request_hash: text(200).nullable().optional(), scored_at: timestamp.nullable().optional(),
    priority: z.number().finite().nonnegative().max(100).optional(),
    attention: z.object({ score: z.number().finite().min(0).max(100), finding: text(200), what_changed: z.string().max(1500), why_now: z.string().max(1500), evaluated_at: timestamp, expires_at: timestamp }).strict().nullable().optional(),
  }).strict()).min(1).max(6),
}).strict();

/** Manual user action only. Malformed requests never reach the paid evaluator. */
export async function POST(request: Request) {
  let raw: unknown;
  try {
    // Limit evidence and parsing work as well as individual schema fields.
    const text = await request.text();
    if (Buffer.byteLength(text) > 64_000) return NextResponse.json({ error: "invalid_request" }, { status: 400 });
    raw = JSON.parse(text);
  } catch { return NextResponse.json({ error: "invalid_request" }, { status: 400 }); }
  const parsed = inputSchema.safeParse(raw);
  if (!parsed.success) return NextResponse.json({ error: "invalid_request" }, { status: 400 });
  const now = Date.now();
  const invalidEvidence = parsed.data.headlines.some(row => Date.parse(row.published_at) > now
    || Date.parse(row.published_at) + 43_200_000 <= now
    || (row.expires_at && Date.parse(row.expires_at) <= now)
    || (row.scored_at && Date.parse(row.scored_at) > now)
    || (row.attention && (Date.parse(row.attention.expires_at) <= now || Date.parse(row.attention.evaluated_at) > now))
    || (row.scores && (row.scores.identity < .90 || row.scores.relevance < .65 || row.scores.materiality < .40)));
  if (invalidEvidence) return NextResponse.json({ error: "invalid_evidence" }, { status: 400 });
  try {
    const result = await judgeMarketNews(parsed.data satisfies MarketJudgeInput);
    return NextResponse.json(result);
  } catch (error) {
    const code = error && typeof error === "object" && "code" in error ? error.code : null;
    if (code === "daily_cap_reached") return NextResponse.json({ error: "daily_cap_reached" }, { status: 429 });
    if (code === "typesafe_not_configured") return NextResponse.json({ error: "typesafe_not_configured" }, { status: 503 });
    // Never echo provider messages, arbitrary exception codes or malformed ledger data.
    return NextResponse.json({ error: "typesafe_unavailable" }, { status: 503 });
  }
}
