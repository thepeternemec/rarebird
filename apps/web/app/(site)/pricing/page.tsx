import { APP_MONTHLY_PRICE, MICRO_PER_DOLLAR, PRICE } from "@/lib/pricing";
import { pageMetadata } from "@/lib/seo";
import { Check } from "lucide-react";
import { PublicPage, PageHero, PageButton, PageSection, SectionHeading, PageFAQ } from "@/components/site/public-page";
import "./pricing.css";

const rate = (micro: number) => `$${micro / MICRO_PER_DOLLAR}`;

export const metadata = pageMetadata("/pricing", "Rarebird Pricing | Polymarket Research & AI Signals",
  `Use Rarebird free during early access. Starting in 2027, ${APP_MONTHLY_PRICE} per month gives you unlimited use of the app, including AI analysis of prediction markets.`);

export default function Pricing() {
  return <PublicPage active="/pricing" className="rb-pricing-page" strip={false}>
    <PageHero eyebrow="Rarebird pricing" title={<>Free today. <span>{APP_MONTHLY_PRICE} a month in 2027.</span></>}
      description="Compare Polymarket odds with the latest reporting. Follow the sources and see which facts could change the outcome." />

    <PageSection id="openings" aria-label="App pricing" className="rb-price-section">
      <div className="rb-price-grid rb-app-plans">
        <article className="rb-price-card">
          <header><h2>Early access</h2><span className="rb-price-badge">Available now</span></header>
          <p className="rb-price-amount"><strong>Free</strong></p>
          <ul className="rb-price-list">
            <li><Check size={16} aria-hidden="true" />Follow developing stories and market prices.</li>
            <li><Check size={16} aria-hidden="true" />Save signals to your watchlist and share them.</li>
            <li><Check size={16} aria-hidden="true" />Open AI briefs within a shared daily allowance.</li>
          </ul>
          <PageButton href="/app/markets">Explore prediction markets</PageButton>
        </article>
        <article className="rb-price-card rb-price-unlimited">
          <header><h2>Rarebird Unlimited</h2><span className="rb-price-badge">Starting in 2027</span></header>
          <p className="rb-price-amount"><strong>{APP_MONTHLY_PRICE}</strong> <span>per month</span></p>
          <ul className="rb-price-list">
            <li><Check size={16} aria-hidden="true" />Unlimited app usage, including AI briefs.</li>
            <li><Check size={16} aria-hidden="true" />Full access to Polymarket, Hyperliquid, stock and crypto research.</li>
            <li><Check size={16} aria-hidden="true" />Check each brief against its original sources.</li>
          </ul>
          <p className="rb-price-note">Billing is not enabled. You can try the app today without a card or wallet.</p>
        </article>
      </div>
    </PageSection>

    <PageSection id="agents" aria-labelledby="agent-pricing-title" className="rb-price-section">
      <SectionHeading id="agent-pricing-title" title="API and MCP for agents"
        description="Agent access is separate from the app plan. API and MCP reads are free during early access. These are planned rates, not active charges." />
      <div className="rb-price-grid">
        <article className="rb-price-card">
          <header><h3>Empty response</h3><span className="rb-price-badge">Planned</span></header>
          <p className="rb-price-amount"><strong>{rate(PRICE.checkEmpty)}</strong><span>per request</span></p>
          <p className="rb-price-sub">$0.50 per 1,000 requests</p>
          <p className="rb-price-note">A check returns no new evidence that meets the feed’s criteria.</p>
        </article>
        <article className="rb-price-card">
          <header><h3>Evidence response</h3><span className="rb-price-badge">Planned</span></header>
          <p className="rb-price-amount"><strong>{rate(PRICE.checkMoved)}</strong><span>per request</span></p>
          <p className="rb-price-sub">$4.00 per 1,000 requests</p>
          <p className="rb-price-note">A check returns scored reports with sources and publication times.</p>
        </article>
      </div>
      <PageButton href="/docs/quickstart" variant="text">Connect an agent</PageButton>
    </PageSection>

    <PageSection className="rb-price-faq rb-faq-layout">
      <SectionHeading title="Pricing questions" />
      <PageFAQ items={[
        { question: "What’s in an AI brief?", answer: "Jev by TypeSafe AI checks how the evidence relates to the market. When the evidence is strong enough, GPT-6.3 Astra explains the case, what to watch next and what could change the conclusion." },
        { question: "What happens when the daily allowance runs out?", answer: "During early access, everyone shares a daily allowance for AI briefs. You can still browse the feed, read sources and share signals. New briefs become available again at midnight UTC." },
        { question: "Can I subscribe now?", answer: `The ${APP_MONTHLY_PRICE} monthly plan starts in 2027. Early access is free and does not start a subscription.` },
      ]} />
    </PageSection>
  </PublicPage>;
}
