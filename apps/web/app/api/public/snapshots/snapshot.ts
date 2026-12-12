/** Anonymous CDN adapter for canonical saved-snapshot reads. No counters or upstream collection. */
const PREFIX = "/api/public/snapshots/";
const BEAT = /^b_[0-9a-f]{12}$/;
const integer = (value: string, max: number) => /^[1-9][0-9]{0,2}$/.test(value) && Number(value) <= max;
const cursor = (value: string) => /^[1-9][0-9]{0,18}$/.test(value) && BigInt(value) <= 9223372036854775807n;
const rules: Record<string, Record<string, (value: string) => boolean>> = {
  markets: {},
  attention: { asset: v => v === "equity" || v === "crypto", beat_id: v => BEAT.test(v), limit: v => integer(v, 50) },
  events: { beat_id: v => BEAT.test(v), limit: v => integer(v, 50), before: cursor },
  "stock-screener": { alert_id: v => /^stock_[a-zA-Z0-9_-]{1,80}$/.test(v), after: v => /^\d{1,18}$/.test(v), limit: v => integer(v, 50) },
  "asset-engine/feed": { beat_id: v => BEAT.test(v), limit: v => integer(v, 50), before_id: cursor },
  catalysts: { beat_id: v => BEAT.test(v), limit: v => integer(v, 12) },
  "stock-quotes": { beats: v => {
    const ids = v.split(",");
    return ids.length >= 1 && ids.length <= 100 && new Set(ids).size === ids.length && ids.every(id => BEAT.test(id));
  } },
};

/** Returns null rather than broadening the public whitelist. No absolute URLs. */
export function publicSnapshotPath(path: string): string | null {
  if (!path.startsWith("/api/v2/") || path.length > 2048 || path.includes("#")) return null;
  const url = new URL(path, "https://snapshot.invalid");
  const endpoint = url.pathname.slice("/api/v2/".length);
  const query = validateQuery(endpoint, url.searchParams);
  if (query === null) return null;
  return PREFIX + endpoint + (query ? "?" + query : "");
}

function validateQuery(endpoint: string, params: URLSearchParams): string | null {
  if (!Object.hasOwn(rules, endpoint) || params.toString().length > 1800) return null;
  const allowed = rules[endpoint]!;
  const seen = new Set<string>();
  for (const [key, value] of params) {
    if (seen.has(key) || !Object.hasOwn(allowed, key) || !allowed[key]!(value)) return null;
    seen.add(key);
  }
  if (endpoint === "asset-engine/feed" && !seen.has("beat_id") || endpoint === "stock-quotes" && !seen.has("beats")) return null;
  const sorted = new URLSearchParams(params);
  sorted.sort();
  return sorted.toString();
}

const noStore = { "Cache-Control": "no-store", "Vercel-CDN-Cache-Control": "no-store", "CDN-Cache-Control": "no-store" };
const failure = (status: number, code: string) => Response.json({ error: { code } }, { status, headers: noStore });
export type SnapshotFetch = (request: Request) => Response | Promise<Response>;

/** Canonical API computes a deadline from retained evidence before serializing.
 * Forward that bounded deadline, never extend it or add stale-while-revalidate.
 * No body clone, JSON reparse or additional storage read is needed here. */
export async function servePublicSnapshot(request: Request, fetcher: SnapshotFetch): Promise<Response> {
  if (request.method !== "GET") return failure(405, "method_not_allowed");
  if (["authorization", "cookie", "proxy-authorization", "x-api-key"].some(name => request.headers.has(name))) return failure(400, "anonymous_only");
  const url = new URL(request.url);
  if (!url.pathname.startsWith(PREFIX) || request.url.length > 4096) return failure(400, "invalid_snapshot");
  const endpoint = url.pathname.slice(PREFIX.length), query = validateQuery(endpoint, url.searchParams);
  if (query === null) return failure(400, "invalid_snapshot");
  url.pathname = "/api/v2/" + endpoint; url.search = query;
  let upstream: Response;
  try { upstream = await fetcher(new Request(url, { headers: { Accept: "application/json" }, signal: request.signal })); }
  catch { return failure(503, "snapshot_unavailable"); }
  if (upstream.headers.has("set-cookie")) return failure(503, "invalid_snapshot_response");
  const policy = upstream.headers.get("cache-control") ?? "", match = policy.match(/(?:^|,)\s*s-maxage=(\d+)(?:,|$)/);
  const ttl = upstream.status === 200 && !/no-store|private/i.test(policy) ? Math.min(30, Number(match?.[1] ?? 0)) : 0;
  const headers = new Headers(noStore);
  headers.set("Content-Type", upstream.headers.get("content-type") ?? "application/json");
  if (ttl > 0) headers.set("Vercel-CDN-Cache-Control", `public, s-maxage=${ttl}`);
  if (upstream.headers.has("retry-after")) headers.set("Retry-After", upstream.headers.get("retry-after")!);
  return new Response(upstream.body, { status: upstream.status, headers });
}
