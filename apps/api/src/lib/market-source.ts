import type { Freshness } from "@rarebird/contracts";

export async function getJson<T>(url: string, fetchImpl: typeof fetch = fetch): Promise<T> {
  const response = await fetchImpl(url, {
    signal: AbortSignal.timeout(8_000),
    headers: { accept: "application/json", "user-agent": "rarebird/0.3" },
  });
  if (!response.ok) throw new Error(`${new URL(url).host} responded ${response.status}`);
  return (await response.json()) as T;
}

export function freshness(fetchedAt: number, ttlMs: number, upstreamCadence: string): Freshness {
  const ageMs = Math.max(0, Date.now() - fetchedAt);
  const ageSeconds = Math.round(ageMs / 1000);
  return {
    status: ageMs >= ttlMs ? "stale" : "fresh",
    age_seconds: ageSeconds,
    refresh_in_seconds: Math.max(0, Math.round(ttlMs / 1000) - ageSeconds),
    upstream_cadence: upstreamCadence,
  };
}
