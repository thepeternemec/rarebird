import "server-only";
export function authConfig() {
  const url = process.env.SUPABASE_URL ?? process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY ?? process.env.SUPABASE_PUBLISHABLE_KEY ?? process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
  if (!url || !key) return null;
  // Deliberately never fall back to a secret/service-role key for user auth.
  try {
    const parsed = new URL(url);
    if (parsed.username || parsed.password || key.startsWith("sb_secret_") ||
        (parsed.protocol !== "https:" && !(parsed.protocol === "http:" && ["localhost", "127.0.0.1"].includes(parsed.hostname)))) return null;
    return { url: parsed.origin, key };
  } catch { return null; }
}
