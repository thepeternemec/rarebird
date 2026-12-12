import { pageMetadata } from "@/lib/seo";
import { PublicPage, PageHero, PageButton, PageSection, InsetPanel } from "@/components/site/public-page";
export const metadata = pageMetadata('/keys', 'Public API Access | Rarebird', 'Use Rarebird’s five MCP and REST capabilities without an account key during early access. Sign-in, API-key issuance and billing are not enabled.');
export default function Keys() {
  return <PublicPage active="/keys">
    <PageHero eyebrow="Public early access" title={<>Your workflow.<br /><span>No key required.</span></>}
      description="The app and five MCP/API capabilities are open without an account or credit card. Your agent reads the same saved findings as the workspace."
      actions={<><PageButton href="/docs/quickstart">Connect your agent</PageButton><PageButton href="/docs/connect" variant="secondary">Read the API reference</PageButton></>}
      note="Sign-in, API-key issuance and billing are not enabled." />
    <PageSection aria-label="Current access"><InsetPanel><h2>Start with public reads</h2><p>Resolve an exact asset, discover attention candidates, read its price and reporting, follow accepted evidence, or ask a plain-language question. Reading a finding does not start a provider or model call.</p><p><a href="/pricing">Planned request pricing</a> is published for feedback and is not an active charge.</p></InsetPanel></PageSection>
  </PublicPage>;
}
