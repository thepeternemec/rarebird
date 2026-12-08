import { ImageResponse } from "next/og";
import { getSharedDiscovery } from "@/lib/shared-discovery-server";
export const runtime = "nodejs";
export async function GET(_request: Request, { params }: { params: Promise<{ id: string }> }) {
  const shared = await getSharedDiscovery((await params).id);
  if (!shared) return new Response("Discovery unavailable", { status: 404 });
  const row = shared.assessment, headline = Array.from(row.what_changed).slice(0, 230).join("") + (Array.from(row.what_changed).length > 230 ? "…" : "");
  return new ImageResponse(<div style={{ display: "flex", flexDirection: "column", width: "100%", height: "100%", background: "#111112", color: "#fafafa", padding: "54px 64px", fontFamily: "sans-serif" }}>
    <div style={{ display: "flex", justifyContent: "space-between", fontSize: 22, color: "#aaa" }}><span>RAREBIRD</span><span>SHARED INTELLIGENCE</span></div>
    <div style={{ display: "flex", gap: 20, alignItems: "center", marginTop: 44 }}><span style={{ fontSize: 48 }}>{row.ticker.slice(0, 20)}</span><span style={{ fontSize: 24, color: "#aaa" }}>{row.label.slice(0, 50)} · {row.asset === "crypto" ? "Crypto" : "Stock"}</span></div>
    <div style={{ display: "flex", marginTop: 28, fontSize: headline.length > 150 ? 34 : 43, lineHeight: 1.24, letterSpacing: "-0.8px", overflow: "hidden", maxHeight: 215 }}>{headline}</div>
    <div style={{ display: "flex", flexDirection: "column", gap: 12, marginTop: "auto", borderTop: "1px solid #444", paddingTop: 23, fontSize: 20, color: "#aaa" }}><span>Saved assessment · {row.evaluated_at.slice(0, 16).replace("T", " ")} UTC</span><span>Evidence inside · not a forecast · rarebird.network</span></div>
  </div>, { width: 1200, height: 630, headers: { "Cache-Control": "public, max-age=60, s-maxage=60" } });
}
