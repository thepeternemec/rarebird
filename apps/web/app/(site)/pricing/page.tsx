import { PRICE, MICRO_PER_DOLLAR } from "@/lib/pricing";
import { pageMetadata } from "@/lib/seo";
import { Check } from "lucide-react";
import { PublicPage, PageHero, PageButton, PageSection, SectionHeading, PageFAQ } from "@/components/site/public-page";
import "./pricing.css";
const rate = (micro: number) => `$${micro / MICRO_PER_DOLLAR}`;
export const metadata = pageMetadata("/pricing", "Planned App & Agent Pricing | Rarebird", "Rarebird is open in free early access. Explore planned per-request agent pricing; billing is not enabled.");
export default function Pricing() {
  return <PublicPage active="/pricing" className="rb-pricing-page">
    <PageHero eyebrow="Free early access" title={<>Simple pricing.<br /><span>Pay for evidence, not prompts.</span></>}
      description="The app, REST API and MCP are open now. These are planned per-request agent rates — billed only when a request returns something useful."
      actions={<PageButton href="#agents">See the planned rates</PageButton>} />
    <PageSection id="agents" aria-labelledby="agent-pricing-title" className="rb-price-section">
      <SectionHeading id="agent-pricing-title" eyebrow="Planned agent rates" title={<>Two requests.<br /><span>Two prices.</span></>} />
      <div className="rb-price-grid">
        <article className="rb-price-card">
          <header><span className="rb-price-kind">Empty response</span><span className="rb-price-badge">Planned</span></header>
          <p className="rb-price-amount"><strong>{rate(PRICE.checkEmpty)}</strong><span>per request</span></p>
          <p className="rb-price-sub">$0.50 per 1,000 requests</p>
          <ul className="rb-price-list">
            <li><Check size={15} aria-hidden="true" />A check with no new accepted evidence</li>
            <li><Check size={15} aria-hidden="true" />Same identity, freshness and source metadata</li>
            <li><Check size={15} aria-hidden="true" />No model is called by a read</li>
          </ul>
        </article>
        <article className="rb-price-card rb-price-card--accent">
          <header><span className="rb-price-kind">Evidence response</span><span className="rb-price-badge">Planned</span></header>
          <p className="rb-price-amount"><strong>{rate(PRICE.checkMoved)}</strong><span>per request</span></p>
          <p className="rb-price-sub">$4.00 per 1,000 requests</p>
          <ul className="rb-price-list">
            <li><Check size={15} aria-hidden="true" />A bounded pack of useful scored evidence</li>
            <li><Check size={15} aria-hidden="true" />Original sources and timestamps attached</li>
            <li><Check size={15} aria-hidden="true" />Each later check or page is a separate request</li>
          </ul>
        </article>
      </div>
      <p className="rb-price-free">App, API and MCP are free during early access. Billing, subscriptions, credits and account keys are not enabled yet.</p>
      <PageButton href="/docs" variant="secondary">Read the API guide</PageButton>
    </PageSection>
    <PageSection className="rb-price-faq">
      <SectionHeading eyebrow="Questions" title="Before you connect." />
      <PageFAQ items={[
        { question: "Can I connect an agent today?", answer: "Yes. Connect the public MCP endpoint or use the five REST capabilities. No Rarebird account key is needed during early access." },
        { question: "Does reading a finding call a model?", answer: "No. The tools read the same saved evidence as the app. Background Jev scoring is controlled separately by the operator." },
        { question: "Will I need an account key?", answer: "The snapshot runtime supports public reads without account keys. Future billing and access policies will be announced before paid access starts." },
      ]} />
    </PageSection>
  </PublicPage>;
}
