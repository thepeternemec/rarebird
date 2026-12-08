import { pageMetadata } from "@/lib/seo";
import StatusBoard from "@/components/site/status-board";
import {
  CardTray,
  FeatureCard,
  InsetPanel,
  PageButton,
  PageHero,
  PageSection,
  PublicPage,
  SectionHeading,
} from "@/components/site/public-page";
import "./status.css";

export const metadata = {
  ...pageMetadata("/status", "Market Data & MCP Service Status | Rarebird", "Check Rarebird’s stock and crypto news collection, market data and MCP availability. View operational checks and the public status feed."),
  alternates: { canonical: "/status", types: { "application/atom+xml": "https://www.rarebird.network/api/status/feed" } },
};

export default function StatusPage() {
  return <PublicPage active="/status" className="status-page">
    <PageHero
      eyebrow="Rarebird operations"
      title="Service status."
      description="Recorded checks for news delivery, agent connectivity and collection freshness."
      actions={<>
        <PageButton href="/api/status/feed">Status feed</PageButton>
        <PageButton href="/api/status" variant="secondary">JSON status</PageButton>
      </>}
      note="A record of observed checks, not an independent uptime guarantee."
    />

    <PageSection aria-label="Recorded service checks">
      <noscript><InsetPanel><p>Enable JavaScript to view service checks here, or open the <a href="/api/status">JSON status</a> or <a href="/api/status/feed">status feed</a>.</p></InsetPanel></noscript>
      <StatusBoard />
    </PageSection>

    <PageSection aria-labelledby="status-reading-title">
      <SectionHeading eyebrow="Reading the record" id="status-reading-title" title={<>Useful checks.<br />Explicit limits.</>} align="center" />
      <CardTray columns={3}>
        <FeatureCard eyebrow="01 / The monitor" title="What these checks mean" description="Every five minutes, Rarebird tests a news API request and an MCP news lookup, then checks the last successful collection time for every supported topic." />
        <FeatureCard eyebrow="02 / The freshness" title="Freshness, clearly stated" description="A topic is fresh when its last successful check falls within its configured refresh window. A successful check can return no headlines. Delayed collection is shown separately from connection failures." />
        <FeatureCard eyebrow="03 / The limits" title="A record of observed checks" description="The feed contains automated check results, with up to 24 hours shown here. Missing or old checks mean status is unknown. Monitoring runs on Rarebird’s infrastructure and cannot independently verify a complete hosting outage." />
      </CardTray>
      <div className="status-contact">
        <span>Something looks wrong?</span>
        <PageButton href="mailto:contact@rarebird.network" variant="text">contact@rarebird.network</PageButton>
        <PageButton href="/api/status" variant="text">JSON status</PageButton>
      </div>
    </PageSection>
  </PublicPage>;
}
