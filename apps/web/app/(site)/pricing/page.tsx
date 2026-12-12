import { PRICE, MICRO_PER_DOLLAR } from "@/lib/pricing";
import { pageMetadata } from "@/lib/seo";
import { Bot, Braces, Clock3 } from "lucide-react";
import { PublicPage, PageHero, PageButton, PageSection, SectionHeading, CardTray, FeatureCard, PageFAQ } from "@/components/site/public-page";
import "./pricing.css";
const rate = (micro: number) => `$${micro / MICRO_PER_DOLLAR}`;
export const metadata = pageMetadata("/pricing", "Planned App & Agent Pricing | Rarebird", "Rarebird is open in free early access. Explore planned per-request agent pricing; billing is not enabled.");
export default function Pricing() {
  return <PublicPage active="/pricing" className="rb-pricing-page">
    <PageHero eyebrow="Free early access" title={<>Market intelligence.<br /><span>For you and your agent.</span></>}
      description="A simpler workspace and five agent tools, backed by the same source-linked market and news evidence."
      actions={<PageButton href="#agents" variant="secondary"><Bot size={16} aria-hidden="true" />Planned agent rates</PageButton>}
      note={<><Clock3 size={14} aria-hidden="true" /> App, API and MCP are open. Billing is not enabled.</>} />
    <PageSection id="agents" aria-labelledby="agent-pricing-title">
      <SectionHeading id="agent-pricing-title" eyebrow="Agent requests" title={<>Pay for the request.<br /><span>Keep the evidence together.</span></>} />
      <CardTray columns={2}>
        <FeatureCard icon={<Braces size={28} />} title={rate(PRICE.checkEmpty)} eyebrow="Planned · per empty feed response"><p>$0.50 per 1,000 requests. A check with no new accepted evidence.</p></FeatureCard>
        <FeatureCard icon={<Bot size={28} />} title={rate(PRICE.checkMoved)} eyebrow="Planned · per evidence feed response"><p>$4.00 per 1,000 requests. A bounded pack of useful scored evidence, with original sources and timestamps.</p></FeatureCard>
      </CardTray>
      <p>These are planned prices, not active charges. Each later check or additional page is a separate request. Payments, subscriptions, credits and account keys are not enabled in the snapshot version.</p>
      <PageButton href="/docs">Explore the technology</PageButton>
    </PageSection>
    <PageSection><PageFAQ items={[
      { question: "Can I connect an agent today?", answer: "Yes. Connect the public MCP endpoint or use the five REST capabilities. No Rarebird account key is needed during early access." },
      { question: "Does reading a finding call a model?", answer: "No. The tools read the same saved evidence as the app. Background Jev scoring is controlled separately by the operator." },
      { question: "Will I need an account key?", answer: "The snapshot runtime supports public reads without account keys. Future billing and access policies will be announced before paid access starts." },
    ]} /></PageSection>
  </PublicPage>;
}
