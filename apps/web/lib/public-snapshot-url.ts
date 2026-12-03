const SNAPSHOTS = new Set(["attention", "stock-screener", "events", "asset-engine/feed", "catalysts", "stock-quotes", "markets"]);

/** Only this deployment's anonymous, zero-cost latest reads use the public CDN facade. */
export function publicSnapshotUrl(apiBase: string, endpoint: string, bypass = false, origin = typeof window === "undefined" ? undefined : window.location.origin): string {
  const base = apiBase.replace(/\/$/, "");
  const normal = base + endpoint;
  if (bypass || !endpoint.startsWith("/v2/")) return normal;
  const [path, query = ""] = endpoint.slice(4).split("?");
  if (!path || !SNAPSHOTS.has(path)) return normal;
  if (base !== "/api") {
    try { const url = new URL(base); if (!origin || url.origin !== origin || url.pathname !== "/api" || url.search || url.hash) return normal; }
    catch { return normal; }
  }
  return "/api/public/snapshots/" + path + (query ? "?" + query : "");
}
