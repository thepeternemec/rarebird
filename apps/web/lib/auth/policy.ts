/** No host, redirect, provider or account identifier from a form is trusted. */
export const AUTH_PROVIDERS = [
  { id: "google", label: "Google" },
  { id: "apple", label: "Apple" },
  { id: "x", label: "X" },
] as const;
export type AuthProvider = typeof AUTH_PROVIDERS[number]["id"];
export function authProvider(value: unknown): AuthProvider | null {
  return AUTH_PROVIDERS.some(provider => provider.id === value) ? value as AuthProvider : null;
}
const DESTINATIONS = new Set(["/account", "/app", "/app/stocks", "/app/crypto", "/keys"]);
export function safeAuthNext(value: unknown): string {
  return typeof value === "string" && DESTINATIONS.has(value) ? value : "/account";
}
export function authOrigin(): string {
  // Explicit configuration only. Never build OAuth redirects from Host or
  // x-forwarded-host, which can be supplied by an untrusted request.
  const value = process.env.RAREBIRD_AUTH_ORIGIN || "https://www.rarebird.network";
  const url = new URL(value);
  const local = ["localhost", "127.0.0.1", "[::1]"].includes(url.hostname);
  if (url.username || url.password || url.search || url.hash || url.pathname !== "/" ||
      (url.protocol !== "https:" && !(local && url.protocol === "http:"))) throw new Error("Invalid auth origin");
  return url.origin;
}
export const PRIVATE_AUTH_HEADERS = {
  "Cache-Control": "private, no-store, max-age=0, must-revalidate",
  "Vercel-CDN-Cache-Control": "no-store",
  "CDN-Cache-Control": "no-store",
  "Pragma": "no-cache",
  "Expires": "0",
  "Referrer-Policy": "no-referrer",
};
