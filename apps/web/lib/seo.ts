import type { Metadata } from "next";

export const SITE_ORIGIN = "https://www.rarebird.network";
export const SITE_TITLE = "Rarebird | TypeSafe AI Research for Prediction Markets";
export const SITE_DESCRIPTION = "Rarebird runs TypeSafe AI technology to find empirical edge in prediction markets: fast multilingual crawlers, source credibility, event-to-market mapping and timestamped probability with calibration.";

/** Actual public pages only: exclude redirects, private account flows and API routes. */
export const INDEXABLE_PATHS = [
  "/", "/app", "/app/stocks", "/app/crypto", "/app/markets", "/connect", "/tokens", "/market-checks", "/for-agents",
  "/docs", "/docs/connect", "/docs/data", "/docs/intelligence", "/docs/quickstart", "/docs/try",
  "/faq", "/keys", "/legal/cookies", "/legal/privacy", "/legal/terms", "/llms", "/pricing", "/status",
] as const;
export type IndexablePath = typeof INDEXABLE_PATHS[number];

/** Use the same truthful description and identity in search results and shared links. */
export function pageMetadata(path: IndexablePath, title: string, description: string): Metadata {
  const url = new URL(path, SITE_ORIGIN).href;
  return {
    title, description,
    alternates: { canonical: url },
    openGraph: { type: "website", url, siteName: "Rarebird", title, description, locale: "en_US",
      images: [{ url: `${SITE_ORIGIN}/share-card`, width: 1200, height: 630, alt: "Rarebird — Stock and crypto intelligence for AI agents" }] },
    twitter: { card: "summary_large_image", site: "@rarebird___", title, description, images: [`${SITE_ORIGIN}/share-card`] },
  };
}

/** Public brand facts only. No invented reviews, investment returns or product offers. */
export const SITE_SCHEMA = {
  "@context": "https://schema.org",
  "@graph": [
    {
      "@type": "Organization", "@id": `${SITE_ORIGIN}/#organization`,
      name: "Rarebird", url: SITE_ORIGIN,
      logo: { "@type": "ImageObject", url: `${SITE_ORIGIN}/icon.png` },
      sameAs: ["https://github.com/thepeternemec/rarebird", "https://x.com/rarebird___",
        "https://www.linkedin.com/company/in-rarebird/", "https://www.instagram.com/rarebird.network", "https://t.me/rarebirdnetwork"],
    },
    {
      "@type": "WebSite", "@id": `${SITE_ORIGIN}/#website`,
      name: "Rarebird", alternateName: "RAREBIRD", url: SITE_ORIGIN,
      description: SITE_DESCRIPTION, inLanguage: "en",
      publisher: { "@id": `${SITE_ORIGIN}/#organization` },
    },
  ],
};
export function structuredDataJson(value: unknown): string {
  return JSON.stringify(value).replace(/</g, "\\u003c");
}
