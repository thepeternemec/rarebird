import { NextResponse, type NextRequest } from "next/server";
import deploymentMode from "../../deployment-mode.json";

// Keep legacy callback parameters out of redirects, caches and referrers.
const PRIVATE_AUTH_HEADERS = {
  "Cache-Control": "private, no-store, max-age=0, must-revalidate",
  "Vercel-CDN-Cache-Control": "no-store",
  "CDN-Cache-Control": "no-store",
  "Pragma": "no-cache",
  "Expires": "0",
  "Referrer-Policy": "no-referrer",
};

export function middleware(request: NextRequest) {
  // Keep the public website available while every application/backend entry
  // point is stopped. This runs before route handlers or snapshot reads.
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
  if (/^\/(?:auth|account|sign-in)(?:\/|$)/.test(request.nextUrl.pathname)) {
    if (request.nextUrl.pathname.startsWith("/auth/") || !["GET", "HEAD"].includes(request.method)) {
      return NextResponse.json({ error: { code: "authentication_disabled", message: "Public Rarebird access does not require sign-in." } }, { status: 503, headers: PRIVATE_AUTH_HEADERS });
    }
    return NextResponse.redirect(new URL("/app/stocks", request.url), { headers: PRIVATE_AUTH_HEADERS });
  }
  if (request.nextUrl.pathname === "/" && (request.nextUrl.searchParams.has("beat") || request.nextUrl.searchParams.has("market"))) {
    const destination = request.nextUrl.clone(), beat = destination.searchParams.get("beat");
    const market = destination.searchParams.get("market"); destination.search = "";
    if (beat && /^b_[0-9a-f]{12}$/.test(beat)) { destination.pathname = "/app"; destination.searchParams.set("topic", beat); }
    else destination.pathname = market === "crypto" ? "/app/crypto" : "/app/stocks";
    return NextResponse.redirect(destination);
  }
  return NextResponse.next();
}
// Public market pages and shared feed snapshots remain anonymous and cacheable.
export const config = { matcher: ["/((?!_next/static|_next/image|favicon.ico).*)"] };
