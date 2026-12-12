import { createServerClient, type CookieOptions } from "@supabase/ssr";
import { NextResponse, type NextRequest } from "next/server";
import { authConfig } from "./lib/auth/config";
import { PRIVATE_AUTH_HEADERS } from "./lib/auth/policy";
import deploymentMode from "../../deployment-mode.json";

export async function middleware(request: NextRequest) {
  // Keep the public website available while every application/backend entry
  // point is stopped. This runs before auth, route handlers or database reads.
  if (deploymentMode.landingOnly) {
    const path = request.nextUrl.pathname;
    // Operator-only private trials can run while public access stays paused.
    // The Node handler verifies CRON_SECRET before checking the disabled-by-default pipeline flag.
    if (path === "/api/cron/refresh" && request.headers.has("authorization")) return NextResponse.next();
    const headers = { "Cache-Control": "no-store", "Retry-After": "3600", "X-Robots-Tag": "noindex" };
    const api = path === "/api" || path.startsWith("/api/");
    const documentRequest = api && ["GET", "HEAD"].includes(request.method) && request.headers.get("accept")?.includes("text/html");
    if ((api && !documentRequest) || !["GET", "HEAD"].includes(request.method)) {
      return NextResponse.json({ status: "paused", message: deploymentMode.launchMessage }, { status: 503, headers });
    }
    if (documentRequest || /^\/(?:app|auth|account|sign-in|tokens|ask|status|market-checks|discoveries|connect|for-agents)(?:\/|$)/.test(path)
      || /^\/docs\/(?:connect|quickstart|try)(?:\/|$)/.test(path)) {
      const destination = request.nextUrl.clone();
      destination.pathname = "/paused";
      destination.search = "";
      return NextResponse.rewrite(destination, { headers });
    }
    return NextResponse.next();
  }
  if (!deploymentMode.authEnabled && /^\/(?:auth|account|sign-in)(?:\/|$)/.test(request.nextUrl.pathname)) {
    if (request.nextUrl.pathname.startsWith("/auth/") || !["GET", "HEAD"].includes(request.method)) {
      return NextResponse.json({ error: { code: "authentication_disabled", message: "Public Rarebird access does not require sign-in." } }, { status: 503, headers: PRIVATE_AUTH_HEADERS });
    }
    return NextResponse.redirect(new URL("/app/stocks", request.url));
  }
  if (request.nextUrl.pathname === "/" && (request.nextUrl.searchParams.has("beat") || request.nextUrl.searchParams.has("market"))) {
    const destination = request.nextUrl.clone(), beat = destination.searchParams.get("beat");
    const market = destination.searchParams.get("market"); destination.search = "";
    if (beat && /^b_[0-9a-f]{12}$/.test(beat)) { destination.pathname = "/app"; destination.searchParams.set("topic", beat); }
    else destination.pathname = market === "crypto" ? "/app/crypto" : "/app/stocks";
    return NextResponse.redirect(destination);
  }
  if (!/^\/(?:account|auth)(?:\/|$)/.test(request.nextUrl.pathname) && request.nextUrl.pathname !== "/sign-in") return NextResponse.next();
  const writes: { name: string; value: string; options: CookieOptions }[] = [];
  const cacheHeaders: Record<string, string> = {};
  const config = authConfig();
  if (config && request.cookies.getAll().some(cookie => /^sb-.*-auth-token(?:\.\d+)?$/.test(cookie.name))) {
    const client = createServerClient(config.url, config.key, {
      cookieOptions: { httpOnly: true, secure: process.env.NODE_ENV === "production", sameSite: "lax", path: "/" },
      cookies: {
        getAll: () => request.cookies.getAll(),
        setAll(values, headers) {
          values.forEach(cookie => { request.cookies.set(cookie.name, cookie.value); writes.push(cookie); });
          Object.assign(cacheHeaders, headers);
        },
      },
    });
    try { await client.auth.getClaims(); } catch { /* Protected handlers still verify getUser(). */ }
  }
  const response = NextResponse.next({ request });
  writes.forEach(({ name, value, options }) => response.cookies.set(name, value, options));
  Object.entries({ ...cacheHeaders, ...PRIVATE_AUTH_HEADERS }).forEach(([name, value]) => response.headers.set(name, value));
  return response;
}
// Public market pages and shared feed snapshots remain anonymous and cacheable.
export const config = { matcher: ["/((?!_next/static|_next/image|favicon.ico).*)"] };
