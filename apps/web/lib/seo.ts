import type { Metadata } from "next";

export const SITE_ORIGIN = "https://www.rarebird.network";
export const SITE_TITLE = "Rarebird | TypeSafe AI Research for Prediction Markets";
export const SITE_DESCRIPTION = "Rarebird links Polymarket questions to news, prices and settlement rules. Check the evidence with TypeSafe AI and compare signals across crypto, stocks and Hyperliquid.";

/** One directory for the human-readable site map and sitemap.xml.
 * Keep filtered views, redirect aliases, private pages and APIs out of search. */
export const SITE_DIRECTORY = [
  { title: "Markets", pages: [
    ["/app", "Discover signals"], ["/app/markets", "Prediction markets"],
    ["/app/crypto", "Crypto"], ["/app/stocks", "Stocks"],
  ] },
  { title: "Rarebird", pages: [
    ["/", "Home"], ["/market-checks", "Market checks"],
    ["/pricing", "Pricing"], ["/faq", "Help & FAQ"], ["/status", "Service status"],
  ] },
  { title: "AI agents", pages: [
    ["/for-agents", "Rarebird for agents"], ["/connect", "Integration options"],
    ["/docs/quickstart", "Connect an agent"], ["/docs/try", "Example questions"], ["/llms", "Agent guide"],
  ] },
  { title: "Developers", pages: [
    ["/docs", "Documentation"], ["/docs/connect", "API & MCP reference"],
    ["/keys", "API access"], ["/docs/data", "Data coverage"], ["/docs/intelligence", "How signals are scored"],
  ] },
  { title: "Legal", pages: [
    ["/legal/privacy", "Privacy"], ["/legal/terms", "Terms"], ["/legal/cookies", "Cookies"],
  ] },
] as const;
export type IndexablePath = typeof SITE_DIRECTORY[number]["pages"][number][0] | "/sitemap";
export const INDEXABLE_PATHS: readonly IndexablePath[] = [
  ...SITE_DIRECTORY.flatMap(group => group.pages.map(([path]) => path)), "/sitemap",
];
export const PROFILES = {
  GitHub: "https://github.com/thepeternemec/rarebird",
  X: "https://x.com/rarebird___",
  Telegram: "https://t.me/rarebirdnetwork",
  Instagram: "https://www.instagram.com/rarebird.network",
} as const;

/** Use the same truthful description and identity in search results and shared links. */
export function pageMetadata(path: IndexablePath, title: string, description: string): Metadata {
  const url = new URL(path, SITE_ORIGIN).href;
  return {
    title, description,
    alternates: { canonical: url },
    openGraph: { type: "website", url, siteName: "Rarebird", title, description, locale: "en_US",
      images: [{ url: `${SITE_ORIGIN}/share-card`, width: 1200, height: 630, alt: "Rarebird — Prediction markets, crypto and stocks" }] },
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
      sameAs: Object.values(PROFILES),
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
