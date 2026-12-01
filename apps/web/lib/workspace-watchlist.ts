import type { WorkspaceMarket } from "./workspace-links";

export type WatchlistStorage = Pick<Storage, "getItem" | "setItem">;
export type WorkspaceWatchlistSnapshot = { saved: readonly string[]; notice: string | null };
export const LEGACY_CRYPTO_WATCHLIST_KEY = "rarebird:crypto-watchlist";
export const CRYPTO_WATCHLIST_MIGRATION_KEY = "rarebird:workspace-watchlist:crypto:legacy-migrated";
export const WATCHLIST_CHANGE_EVENT = "rarebird:workspace-watchlist-change";
export const WATCHLIST_UNAVAILABLE_NOTICE = "Browser saving is unavailable. Changes are kept only in this tab.";
export const WATCHLIST_MALFORMED_NOTICE = "Saved browser data could not be read safely. Existing data was not changed; changes stay in this tab.";
export const WATCHLIST_MIGRATION_NOTICE = "Saved lists could not finish merging. Existing lists were kept; changes stay in this tab.";
export const EMPTY_WATCHLIST: WorkspaceWatchlistSnapshot = { saved: [], notice: null };

export const workspaceWatchlistKey = (market: WorkspaceMarket) => `rarebird:workspace-watchlist:${market}`;
export function isWorkspaceWatchlistKey(market: WorkspaceMarket, key: string | null) {
  return key === null || key === workspaceWatchlistKey(market) || market === "crypto" && (key === LEGACY_CRYPTO_WATCHLIST_KEY || key === CRYPTO_WATCHLIST_MIGRATION_KEY);
}

function parseList(raw: string | null): { saved: string[]; malformed: boolean } {
  if (raw === null) return { saved: [], malformed: false };
  try {
    const value: unknown = JSON.parse(raw);
    if (!Array.isArray(value)) return { saved: [], malformed: true };
    // Keep unknown/temporarily unavailable asset IDs, not just today's market basket.
    const strings = value.filter((id): id is string => typeof id === "string" && id.length > 0);
    return { saved: [...new Set(strings)], malformed: strings.length !== value.length };
  } catch { return { saved: [], malformed: true }; }
}

function writeList(storage: WatchlistStorage, market: WorkspaceMarket, saved: readonly string[]) {
  const value = JSON.stringify(saved), key = workspaceWatchlistKey(market);
  storage.setItem(key, value);
  if (storage.getItem(key) !== value) throw new Error("Saved list write could not be verified");
}

type ReadResult = WorkspaceWatchlistSnapshot & { writable: boolean };
function readList(storage: WatchlistStorage | null, market: WorkspaceMarket, fallback: readonly string[]): ReadResult {
  if (!storage) return { saved: fallback, notice: WATCHLIST_UNAVAILABLE_NOTICE, writable: false };
  let canonical: ReturnType<typeof parseList>, legacy = parseList(null), needsMigration = false;
  try {
    canonical = parseList(storage.getItem(workspaceWatchlistKey(market)));
    if (market === "crypto" && storage.getItem(CRYPTO_WATCHLIST_MIGRATION_KEY) !== "1") {
      const rawLegacy = storage.getItem(LEGACY_CRYPTO_WATCHLIST_KEY);
      needsMigration = rawLegacy !== null;
      legacy = parseList(rawLegacy);
    }
  } catch { return { saved: fallback, notice: WATCHLIST_UNAVAILABLE_NOTICE, writable: false }; }
  const saved = [...new Set([...canonical.saved, ...legacy.saved])];
  if (canonical.malformed || legacy.malformed) {
    return { saved: [...new Set([...saved, ...fallback])], notice: WATCHLIST_MALFORMED_NOTICE, writable: false };
  }
  if (needsMigration) {
    try {
      // Commit the complete union first. Never retire legacy data after a failed write.
      writeList(storage, market, saved);
      // Retain the old value as a backup, but do not merge it again after an unsave.
      storage.setItem(CRYPTO_WATCHLIST_MIGRATION_KEY, "1");
      if (storage.getItem(CRYPTO_WATCHLIST_MIGRATION_KEY) !== "1") throw new Error("Migration marker unavailable");
    } catch { return { saved, notice: WATCHLIST_MIGRATION_NOTICE, writable: false }; }
  }
  return { saved, notice: null, writable: true };
}

/** No network or browser globals; the hook shares one store per market in each tab. */
export function createWorkspaceWatchlistStore(market: WorkspaceMarket, storageProvider: () => WatchlistStorage | null) {
  let snapshot: WorkspaceWatchlistSnapshot = EMPTY_WATCHLIST;
  // Keep failed user changes as explicit desired states so later reads cannot resurrect
  // an unsaved ID, or discard another star, while browser persistence is unavailable.
  const pending = new Map<string, boolean>();
  function update(toggleId?: string): WorkspaceWatchlistSnapshot {
    let storage: WatchlistStorage | null;
    try { storage = storageProvider(); } catch { storage = null; }
    const baseline = readList(storage, market, snapshot.saved);
    let saved = [...baseline.saved];
    function applyPending() {
      for (const [id, keep] of pending) {
        if (keep && !saved.includes(id)) saved.push(id);
        else if (!keep) saved = saved.filter(value => value !== id);
      }
    }
    applyPending();
    if (toggleId) {
      const keep = !saved.includes(toggleId);
      pending.set(toggleId, keep);
      saved = keep ? [...saved, toggleId] : saved.filter(id => id !== toggleId);
    }
    let notice = baseline.notice;
    if (pending.size && baseline.writable && storage) {
      try { writeList(storage, market, saved); pending.clear(); }
      catch { notice = WATCHLIST_UNAVAILABLE_NOTICE; }
    }
    if (notice !== snapshot.notice || saved.length !== snapshot.saved.length || saved.some((id, index) => id !== snapshot.saved[index])) {
      snapshot = { saved, notice };
    }
    return snapshot;
  }
  return { getSnapshot: () => snapshot, refresh: () => update(), toggle: (id: string) => update(id) };
}
