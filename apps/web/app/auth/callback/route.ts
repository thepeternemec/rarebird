import { cookies } from "next/headers";
import { NextResponse } from "next/server";
import { db, findOrCreateSupabaseAccount } from "@rarebird/db";
import { authClient } from "@/lib/auth/server";
import { authOrigin, PRIVATE_AUTH_HEADERS, safeAuthNext } from "@/lib/auth/policy";
export const dynamic = "force-dynamic";
export async function GET(request: Request) {
  const url = new URL(request.url);
  const origin = authOrigin();
  const jar = await cookies();
  const next = safeAuthNext(jar.get("rb-auth-next")?.value);
  jar.set("rb-auth-next", "", { path: "/auth/callback", maxAge: 0 });
  const fail = () => NextResponse.redirect(`${origin}/sign-in?error=callback`, { status: 303, headers: PRIVATE_AUTH_HEADERS });
  // PKCE exchange and the session cookie must stay on the configured host.
  const code = url.searchParams.get("code");
  if (url.origin !== origin || url.searchParams.has("error") || !code || code.length > 4096) return fail();
  try {
    const client = await authClient();
    if (!client) return fail();
    const exchanged = await client.auth.exchangeCodeForSession(code);
    if (exchanged.error) return fail();
    // Never use the callback/session payload as the authorization decision.
    const { data, error } = await client.auth.getUser();
    if (error || !data.user || data.user.is_anonymous) return fail();
    await findOrCreateSupabaseAccount(db(), { id: data.user.id, email: data.user.email });
    return NextResponse.redirect(`${origin}${next}`, { status: 303, headers: PRIVATE_AUTH_HEADERS });
  } catch { return fail(); }
}
