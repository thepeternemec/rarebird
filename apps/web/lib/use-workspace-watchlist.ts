"use client";

import { useEffect, useState } from "react";
import type { WorkspaceMarket } from "./workspace-links";
import { createWorkspaceWatchlistStore, EMPTY_WATCHLIST, isWorkspaceWatchlistKey, WATCHLIST_CHANGE_EVENT } from "./workspace-watchlist";

const stores = new Map<WorkspaceMarket, ReturnType<typeof createWorkspaceWatchlistStore>>();
function getStore(market: WorkspaceMarket) {
  let store = stores.get(market);
  if (!store) {
    store = createWorkspaceWatchlistStore(market, () => window.localStorage);
    stores.set(market, store);
  }
  return store;
}

/** One canonical list shared by every star, with no reads until after hydration. */
export function useWorkspaceWatchlist(market: WorkspaceMarket) {
  const [snapshot, setSnapshot] = useState(EMPTY_WATCHLIST);
  useEffect(() => {
    const store = getStore(market);
    const onChange = (event: Event) => {
      if ((event as CustomEvent<{ market: WorkspaceMarket }>).detail?.market === market) setSnapshot(store.getSnapshot());
    };
    const onStorage = (event: StorageEvent) => {
      if (isWorkspaceWatchlistKey(market, event.key)) setSnapshot(store.refresh());
    };
    window.addEventListener(WATCHLIST_CHANGE_EVENT, onChange);
    window.addEventListener("storage", onStorage);
    setSnapshot(store.refresh());
    return () => {
      window.removeEventListener(WATCHLIST_CHANGE_EVENT, onChange);
      window.removeEventListener("storage", onStorage);
    };
  }, [market]);
  function toggle(id: string) {
    setSnapshot(getStore(market).toggle(id));
    window.dispatchEvent(new CustomEvent(WATCHLIST_CHANGE_EVENT, { detail: { market } }));
  }
  return { ...snapshot, toggle };
}
