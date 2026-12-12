import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { PublicPage, PageButton } from "@/components/site/public-page";
import deploymentMode from "../../../../../deployment-mode.json";
import "./paused.css";

export const metadata: Metadata = {
  title: "Coming early 2027 | Rarebird",
  description: "The Rarebird app, API and MCP are coming early 2027.",
  robots: { index: false, follow: true },
};

export default function PausedPage() {
  if (!deploymentMode.landingOnly) redirect("/app/stocks");
  return <PublicPage active="/app" skipTo="paused-title" className="rb-paused">
    <section className="rb-paused-content" aria-labelledby="paused-title">
      <span className="rb-paused-label"><span aria-hidden="true">Ⅱ</span> App · API · MCP</span>
      <h1 id="paused-title" tabIndex={-1}>{deploymentMode.launchMessage}</h1>
      <p>We’re building the next version of Rarebird.<br />Follow our updates for the launch.</p>
      <div className="rb-paused-actions"><PageButton href="/" arrow={false}>Back to Rarebird</PageButton><PageButton href="https://x.com/rarebird___" variant="secondary">Follow updates</PageButton></div>
    </section>
  </PublicPage>;
}
