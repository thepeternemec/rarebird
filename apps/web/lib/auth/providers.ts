import "server-only";
import { AUTH_PROVIDERS } from "./policy";
import { authConfig } from "./config";

/** Supabase's public auth settings, never its admin config or client secrets. */
export async function availableProviders() {
  const config = authConfig();
  const enabled = new Set<string>();
  if (config) {
    try {
      const response = await fetch(`${config.url}/auth/v1/settings`, {
        headers: { apikey: config.key }, cache: "no-store", signal: AbortSignal.timeout(4000),
      });
      if (response.ok) {
        const settings = await response.json();
        for (const { id } of AUTH_PROVIDERS) if (settings?.external?.[id] === true) enabled.add(id);
      }
    } catch { /* Fail closed; do not offer broken sign-in buttons. */ }
  }
  return AUTH_PROVIDERS.map(provider => ({ ...provider, enabled: enabled.has(provider.id) }));
}
