import { NextResponse } from "next/server";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const QUERIES = ["Federal Reserve rates", "crypto market", "AI company announcement", "geopolitics"];
const MAX = 8;

function stripEntities(text: string): string {
  return text.replace(/&amp;/g, "&").replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&quot;/g, '"').replace(/&#39;/g, "'").trim();
}

async function fetchQuery(query: string): Promise<{ title: string; url: string; source: string; published_at: string }[]> {
  const url = `https://news.google.com/rss/search?q=${encodeURIComponent(query)}&hl=en-US&gl=US&ceid=US:en`;
  const response = await fetch(url, { next: { revalidate: 600 }, signal: AbortSignal.timeout(12000), headers: { "user-agent": "Mozilla/5.0 (compatible; Rarebird/1.0)" } });
  if (!response.ok) return [];
  const text = await response.text();
  const items = text.match(/<item>[\s\S]*?<\/item>/g) ?? [];
  return items.slice(0, MAX).map(item => {
    const title = stripEntities(item.match(/<title>([\s\S]*?)<\/title>/)?.[1] ?? "");
    const link = stripEntities(item.match(/<link>([\s\S]*?)<\/link>/)?.[1] ?? "");
    const source = stripEntities(item.match(/<source[^>]*>([\s\S]*?)<\/source>/)?.[1] ?? "Google News");
    const published_at = stripEntities(item.match(/<pubDate>([\s\S]*?)<\/pubDate>/)?.[1] ?? "");
    return { title, url: link, source, published_at };
  }).filter(item => item.title && item.url);
}

export async function GET() {
  try {
    const results = await Promise.all(QUERIES.map(query => fetchQuery(query).catch(() => [])));
    const seen = new Set<string>();
    const headlines: { title: string; url: string; source: string; published_at: string }[] = [];
    for (const batch of results) for (const item of batch) {
      const key = item.title.toLowerCase();
      if (seen.has(key)) continue;
      seen.add(key);
      headlines.push(item);
      if (headlines.length >= 24) break;
    }
    return NextResponse.json({ generated_at: new Date().toISOString(), source: "Google News RSS search", count: headlines.length, headlines });
  } catch {
    return NextResponse.json({ error: "news_unavailable" }, { status: 502 });
  }
}
