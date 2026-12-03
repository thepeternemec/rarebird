/** Frontend-only anonymous snapshots. The canonical keyed /api/v2 API is unchanged.
 * There is deliberately no process/origin cache: only a shared CDN hit skips Hono.
 * Every origin fill goes through the existing authentication, limiter and ledger.
 */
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

type Json = Record<string, any>;
const object = (value: unknown): value is Json => !!value && typeof value === "object" && !Array.isArray(value);

/** Read expiry metadata without changing any source values, nulls or partial states.
 * Fail closed on malformed expiry. No stale serving, including error revalidation.
 */
export function snapshotTtl(endpoint: string, payload: unknown, now: number): number {
  if (!object(payload) || payload.error || !Object.hasOwn(rules, endpoint)) return 0;
  const generated = Date.parse(payload.generated_at ?? payload.fetched_at);
  if (!Number.isFinite(generated) || generated > now + 1000) return 0;
  if (endpoint === "attention" && (!['ready', 'partial', 'empty'].includes(payload.status) || !Array.isArray(payload.ranking) || typeof payload.valid_until !== "string")) return 0;
  if (endpoint === "events" && (!['ready', 'partial'].includes(payload.status) || !Array.isArray(payload.events))) return 0;
  if (endpoint === "asset-engine/feed" && (!['not_evaluated', 'not_configured', 'no_evidence'].includes(payload.status) || payload.feed?.status !== "fresh" || payload.usage !== null)) return 0;
  if (endpoint === "catalysts" && (!['ready', 'partial'].includes(payload.status) || !Array.isArray(payload.coverage))) return 0;
  if (endpoint === "stock-quotes" && (payload.source !== "alpaca" || !object(payload.quotes) || !Object.keys(payload.quotes).length && (!object(payload.prices) || !Object.keys(payload.prices).length))) return 0;
  let until = generated + (endpoint === "stock-quotes" ? 10_000 : 20_000);
  if (endpoint === "markets") {
    // The provider basket itself is shared for up to two minutes. Cache only a
    // fresh envelope, never extend that basket's original clock on an edge fill.
    if (payload.source !== "coingecko" || payload.freshness?.status !== "fresh"
      || !['catalog', 'market_cap_ranked', 'tracked_basket'].includes(payload.data?.coverage) || !Array.isArray(payload.data?.assets)
      || !Number.isInteger(payload.ttl_seconds) || payload.ttl_seconds <= 0 || payload.ttl_seconds > 300) return 0;
    until = Math.min(now + 20_000, generated + payload.ttl_seconds * 1000);
  }
  function visit(value: unknown): void {
    if (!value || typeof value !== "object") return;
    for (const [key, child] of Object.entries(value)) {
      if (key === "expires_at" || key === "valid_until") {
        const expiry = typeof child === "string" ? Date.parse(child) : NaN;
        until = Number.isFinite(expiry) ? Math.min(until, expiry) : 0;
      } else visit(child);
    }
  }
  if (endpoint === "attention") {
    // Discovery anchors are frozen historical comparisons, not current evidence.
    // Their old expiry must not disable caching of a fresh saved assessment.
    visit({ valid_until: payload.valid_until });
    for (const row of payload.ranking) {
      if (!object(row) || row.market != null && !object(row.market)) return 0;
      visit({ expires_at: row.expires_at });
      if (row.market != null) visit({ expires_at: row.market.expires_at });
    }
  } else if (endpoint === "stock-screener") {
    if (!['monitoring', 'warming_up', 'market_closed', 'data_hold'].includes(payload.status)
      || !Array.isArray(payload.active) || !Array.isArray(payload.recent) || !Array.isArray(payload.events)) return 0;
    const scanned = Date.parse(payload.source?.last_scan_at);
    if (!Number.isFinite(scanned) || scanned > now + 1000) return 0;
    until = Math.min(until, scanned + 90_000);
    // Journal events and closed/expired recent rows are historical facts, not
    // current setups. Do not rewrite/filter them or treat old expiry as current.
    // Any currently usable alert is bounded by BOTH its validity and expiry.
    for (const alert of payload.active) visit(alert);
    for (const alert of payload.recent) {
      if (!object(alert)) return 0;
      if (alert.closed_at === null && alert.state !== "expired") visit(alert);
    }
  } else visit(payload);
  return Math.max(0, Math.floor((until - now) / 1000));
}

const noStore = { "Cache-Control": "no-store", "Vercel-CDN-Cache-Control": "no-store", "CDN-Cache-Control": "no-store" };
function failure(status: number, code: string): Response {
  return Response.json({ error: { code } }, { status, headers: noStore });
}

export type SnapshotFetch = (request: Request) => Response | Promise<Response>;
/** Dependency injection keeps adapter tests local: never use an external self-fetch. */
export async function servePublicSnapshot(request: Request, fetchApi: SnapshotFetch, clock: () => number = Date.now): Promise<Response> {
  if (request.method !== "GET") return failure(405, "method_not_allowed");
  // Reject, do not silently downgrade a keyed/metered caller. Browser callers must
  // explicitly use credentials: 'omit', even on the same origin.
  if (request.headers.has("authorization") || request.headers.has("cookie") || request.headers.has("proxy-authorization") || request.headers.has("x-api-key")) return failure(400, "anonymous_only");
  const url = new URL(request.url);
  if (!url.pathname.startsWith(PREFIX) || request.url.length > 4096) return failure(400, "invalid_snapshot");
  const endpoint = url.pathname.slice(PREFIX.length);
  const query = validateQuery(endpoint, url.searchParams);
  if (query === null) return failure(400, "invalid_snapshot");
  url.pathname = "/api/v2/" + endpoint;
  url.search = query;
  // An allowlist prevents future auth/session headers from leaking into Hono.
  // Preserve the actual client limiter identity, never use a self-fetch address.
  const headers = new Headers({ accept: "application/json" });
  for (const name of ["x-forwarded-for", "x-real-ip", "x-vercel-forwarded-for", "user-agent", "sec-fetch-mode"]) {
    const value = request.headers.get(name);
    if (value !== null) headers.set(name, value);
  }
  let upstream: Response;
  try { upstream = await fetchApi(new Request(url, { method: "GET", headers, signal: request.signal, credentials: "omit" })); }
  catch { return failure(503, "snapshot_unavailable"); }
  // A response allowlist strips ALL user/rate/balance/trial/timing/cookie headers,
  // including future ones. The response body is returned byte-for-byte unchanged.
  const outputHeaders = new Headers(noStore);
  const contentType = upstream.headers.get("content-type");
  if (contentType) outputHeaders.set("Content-Type", contentType);
  let ttl = 0;
  const cost = upstream.headers.get("x-rarebird-cost-micro");
  const personalized = upstream.headers.has("set-cookie") || upstream.headers.get("x-ratelimit-tier") === "keyed"
    || [...upstream.headers.keys()].some(name => /^x-rarebird-(?:credits|charged|trial|account)/i.test(name))
    || (cost !== null && cost !== "0") || upstream.headers.has("vary");
  if (upstream.status === 200 && contentType?.includes("application/json") && !personalized) {
    try { ttl = snapshotTtl(endpoint, await upstream.clone().json(), clock()); } catch { /* never cache malformed JSON */ }
  }
  if (ttl > 0) {
    // force-dynamic disables Next's route cache, not Vercel's explicit CDN policy.
    // Browsers/downstream CDNs revalidate; only Vercel gets a short shared TTL.
    outputHeaders.set("Cache-Control", "public, max-age=0, must-revalidate");
    outputHeaders.set("Vercel-CDN-Cache-Control", `public, max-age=${ttl}, must-revalidate`);
  }
  if (upstream.status === 429 && upstream.headers.has("retry-after")) outputHeaders.set("Retry-After", upstream.headers.get("retry-after")!);
  return new Response(upstream.body, { status: upstream.status, statusText: upstream.statusText, headers: outputHeaders });
}
