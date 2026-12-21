import type { ReactNode } from "react";
import { PublicPage } from "@/components/site/public-page";
import "@/components/site/docs-navigation.css";
import "./docs.css";
import "./docs-start.css";

export const metadata = {
  title: "Documentation",
  description:
    "Ask your assistant about company and crypto news. Plain-language setup, example questions, and a technical reference for developers."
};

export default function DocsLayout({ children }: { children: ReactNode }) {
  return <PublicPage strip={false} active="/docs" skipTo="docs-content" className="documentation-page">
    {children}
  </PublicPage>;
}
