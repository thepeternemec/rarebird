import "server-only";
import { createServerClient } from "@supabase/ssr";
import { cookies } from "next/headers";
import { authConfig } from "./config";

/** A new client per request. No browser SDK, localStorage or shared session. */
export async function authClient() {
  const config = authConfig();
  if (!config) return null;
  const jar = await cookies();
  return createServerClient(config.url, config.key, {
    cookieOptions: { httpOnly: true, secure: process.env.NODE_ENV === "production", sameSite: "lax", path: "/" },
    cookies: {
      getAll: () => jar.getAll(),
      setAll(values) {
        // Server Components cannot write cookies; middleware refreshes them.
        // Server Actions and Route Handlers can and must persist these writes.
        try { values.forEach(({ name, value, options }) => jar.set(name, value, options)); }
        catch (error) {
          if (!(error instanceof Error) || !error.message.includes("Cookies can only be modified")) throw error;
        }
      },
    },
  });
}
export async function verifiedUser() {
  const client = await authClient();
  if (!client) return { status: "unavailable" as const, user: null };
  try {
    const { data, error } = await client.auth.getUser();
    if (error) return { status: error.status && error.status >= 500 ? "unavailable" as const : "signed_out" as const, user: null };
    if (!data.user || data.user.is_anonymous) return { status: "signed_out" as const, user: null };
    return { status: "signed_in" as const, user: data.user };
  } catch { return { status: "unavailable" as const, user: null }; }
}
