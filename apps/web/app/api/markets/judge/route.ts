import { NextResponse } from "next/server";
import { judgeMarketNews, type MarketJudgeInput } from "@rarebird/api";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function POST(request: Request) {
  try {
    const body = (await request.json()) as Partial<MarketJudgeInput> & { headlines?: unknown };
    const market = body?.market;
    const headlines = Array.isArray(body?.headlines) ? body.headlines : [];
    if (!market || typeof market.id !== "string" || typeof market.question !== "string" || !Array.isArray(market.outcomes))
      return NextResponse.json({ error: "invalid_request" }, { status: 400 });
    if (market.question.length > 500 || (market.description?.length ?? 0) > 1500 || !headlines.length || headlines.length > 6
      || headlines.some(h => !h || typeof (h as { title?: unknown }).title !== "string" || (h as { title: string }).title.length > 300 || typeof (h as { source?: unknown }).source !== "string" || typeof (h as { published_at?: unknown }).published_at !== "string"))
      return NextResponse.json({ error: "invalid_request" }, { status: 400 });
    const result = await judgeMarketNews({ market, headlines: headlines as MarketJudgeInput["headlines"] });
    return NextResponse.json(result);
  } catch (error) {
    const code = (error as { code?: string }).code;
    if (code === "judge_budget_exhausted") return NextResponse.json({ error: "daily_cap_reached" }, { status: 429 });
    if (code === "typesafe_not_configured") return NextResponse.json({ error: "typesafe_not_configured" }, { status: 503 });
    return NextResponse.json({ error: code ?? "typesafe_unavailable" }, { status: 503 });
  }
}
