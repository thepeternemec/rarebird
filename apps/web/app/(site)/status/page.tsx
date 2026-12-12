import { pageMetadata } from "@/lib/seo";
import StatusBoard from "@/components/site/status-board";
import { InsetPanel, PageButton, PageHero, PageSection, PublicPage } from "@/components/site/public-page";
import "./status.css";

export const metadata = pageMetadata("/status", "Market Data & MCP Service Status | Rarebird", "Check the latest Rarebird snapshot, stock and crypto coverage, saved reporting and TypeSafe AI assessments.");
export default function StatusPage() {
  return <PublicPage active="/status" className="status-page">
    <PageHero eyebrow="Rarebird operations" title="Service status."
      description="The latest published market and news snapshot, with its coverage and collection time."
      actions={<><PageButton href="/app/stocks">Open the app</PageButton><PageButton href="/api/status" variant="secondary">JSON status</PageButton></>}
      note="Saved observations, not an independent uptime guarantee." />
    <PageSection aria-label="Current snapshot status">
      <noscript><InsetPanel><p>Open the <a href="/api/status">JSON status</a> to inspect the saved snapshot.</p></InsetPanel></noscript>
      <StatusBoard />
    </PageSection>
    <PageSection className="status-contact" aria-label="Report a problem"><span>Something looks wrong?</span><PageButton href="mailto:hello@rarebird.network" variant="text">hello@rarebird.network</PageButton></PageSection>
  </PublicPage>;
}
