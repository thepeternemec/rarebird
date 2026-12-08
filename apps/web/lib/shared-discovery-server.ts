import "server-only";
import { cache } from "react";
import { unstable_cache } from "next/cache";
import { readSharedDiscovery } from "@rarebird/api";
const cachedRead = unstable_cache(readSharedDiscovery, ["discovery-share-v1"], { revalidate: 60 });
// Metadata and page share a read. No view-count writes, no upstream/model calls.
export const getSharedDiscovery = cache(async (id: string) => {
  const data = await cachedRead(id);
  return data && Date.parse(data.retained_until) > Date.now() ? data : null;
});
