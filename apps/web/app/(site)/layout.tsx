import type { Metadata, Viewport } from "next";
import { Analytics } from "@vercel/analytics/next";
import "./globals.css";
import "./design-system.css";
import "./site-chrome.css";
import "@/components/site/public-page.css";
import UIMotion from "@/components/site/ui-motion";

export const metadata: Metadata = {
  metadataBase: new URL("https://www.rarebird.network"),
  title: "Rarebird — Financial-market intelligence for AI agents",
  description:
    "Eyes on stocks and crypto for autonomous agents. Market data, news and structured evidence through MCP and API, with broader predictive screening in development.",
  openGraph: {
    type: "website",
    url: "https://www.rarebird.network",
    siteName: "Rarebird",
    title: "Rarebird — Financial-market intelligence for AI agents",
    description:
      "Give autonomous agents eyes on the markets with structured data, traceable evidence and type-safe AI.",
  },
  twitter: {
    card: "summary_large_image",
    title: "Rarebird — Financial-market intelligence for AI agents",
    description:
      "Give autonomous agents eyes on the markets with structured data, traceable evidence and type-safe AI.",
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
const THEME_BOOTSTRAP = `(function(){try{var t=localStorage.getItem("rarebird-theme");document.documentElement.dataset.theme=t==="light"?"light":"dark"}catch(e){document.documentElement.dataset.theme="dark"}})();`;

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" data-theme="dark" suppressHydrationWarning>
      <head>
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

