import { pageMetadata, SITE_ORIGIN, SITE_TITLE, SITE_DESCRIPTION, SITE_SCHEMA, structuredDataJson } from "@/lib/seo";
import type { Metadata, Viewport } from "next";
import { Analytics } from "@vercel/analytics/next";
import "./globals.css";
import "./design-system.css";
import "./site-chrome.css";
import "@/components/site/public-page.css";
import UIMotion from "@/components/site/ui-motion";

const { alternates: _pageCanonical, ...defaultMetadata } = pageMetadata("/", SITE_TITLE, SITE_DESCRIPTION);
export const metadata: Metadata = {
  ...defaultMetadata,
  metadataBase: new URL(SITE_ORIGIN),
  icons: {
    icon: [16, 32, 48, 192, 512].map(size => ({
      url: `/brand/r-logo-${size}.png?v=c2e6ec2e`, type: "image/png", sizes: `${size}x${size}`,
    })),
    apple: { url: "/apple-touch-icon.png?v=c2e6ec2e", type: "image/png", sizes: "180x180" },
    shortcut: "/favicon.ico?v=c2e6ec2e",
  },
};

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  viewportFit: "cover",
};

/**
 * Runs during parse, before React. Without it the page paints dark and then flips,
 * which is worse than not offering a choice.
 */
const THEME_BOOTSTRAP = `(function(){try{var t=localStorage.getItem("rarebird-theme");document.documentElement.dataset.theme=t==="light"||(!t&&(location.pathname==="/app"||location.pathname.startsWith("/app/")))?"light":"dark"}catch(e){document.documentElement.dataset.theme="dark"}})();`;

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" data-theme="dark" suppressHydrationWarning>
      <head>
        <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: structuredDataJson(SITE_SCHEMA) }} />
        <script dangerouslySetInnerHTML={{ __html: THEME_BOOTSTRAP }} />
        <link rel="preload" href="/fonts/geist-latin.woff2" as="font" type="font/woff2" crossOrigin="anonymous" />
        <link rel="preload" href="/fonts/geist-mono-latin.woff2" as="font" type="font/woff2" crossOrigin="anonymous" />
      </head>
      <body>
        <UIMotion />
        {children}
        {/* Page views. Mounted at the root so every route is counted, including
            the docs and the dashboard. */}
        <Analytics />
      </body>
    </html>
  );
}

