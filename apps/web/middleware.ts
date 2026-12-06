import { createServerClient, type CookieOptions } from "@supabase/ssr";
import { NextResponse, type NextRequest } from "next/server";
import { authConfig } from "./lib/auth/config";
import { PRIVATE_AUTH_HEADERS } from "./lib/auth/policy";

export async function middleware(request: NextRequest) {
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
export const config = { matcher: ["/account/:path*", "/sign-in", "/auth/:path*"] };
