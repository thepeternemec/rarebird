import type { Metadata, Viewport } from "next";
import { Analytics } from "@vercel/analytics/next";
import "./globals.css";
import "./design-system.css";
import "./site-chrome.css";
import "@/components/site/public-page.css";
import UIMotion from "@/components/site/ui-motion";

export const metadata: Metadata = {
  metadataBase: new URL("https://www.rarebird.network"),
  title: "Rarebird — Stock opportunity screener for AI agents",
  description:
    "Screen developing US-stock setups with relative-strength checks, source context and lifecycle updates for your AI agent.",
  openGraph: {
    type: "website",
    url: "https://www.rarebird.network",
    siteName: "Rarebird",
    title: "Rarebird — Stock opportunity screener for AI agents",
    description:
      "Developing stock setups, agent alerts and measured follow-through.",
  },
  twitter: {
    card: "summary_large_image",
    title: "Rarebird — Stock opportunity screener for AI agents",
    description:
      "Give your agent the stock setup, the evidence and an update when conditions change.",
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

