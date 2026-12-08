import type { MetadataRoute } from "next";
import { INDEXABLE_PATHS, SITE_ORIGIN } from "@/lib/seo";
/** Canonical public pages, without redirects or artificial modification dates. */
export default function sitemap(): MetadataRoute.Sitemap {
  return INDEXABLE_PATHS.map(path => ({ url: new URL(path, SITE_ORIGIN).href }));
}
