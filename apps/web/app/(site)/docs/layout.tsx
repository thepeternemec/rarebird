import type { ReactNode } from "react";
import { PublicPage } from "@/components/site/public-page";
import "@/components/site/docs-navigation.css";
import "./docs.css";
import "./docs-start.css";

export const metadata = {
  title: "Documentation",
  description:
    "Learn to read Rarebird signals, compare news with market odds and check sources. Includes setup guides for developers."
};

export default function DocsLayout({ children }: { children: ReactNode }) {
  return <PublicPage strip={false} active="/docs" skipTo="docs-content" className="documentation-page">
    {children}
  </PublicPage>;
}
