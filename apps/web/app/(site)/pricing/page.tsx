import { Check, ChevronDown } from "lucide-react";
import FlightSky from "@/components/site/flight-sky";
import { PublicPage, PageHero, PageButton, PageSection, SectionHeading, PageFAQ } from "@/components/site/public-page";
import { APP_MONTHLY_PRICE, MICRO_PER_DOLLAR, PRICE } from "@/lib/pricing";
import { pageMetadata } from "@/lib/seo";
import { stripeCheckoutUrl } from "@/lib/stripe-checkout";
import "./pricing.css";

export const metadata = pageMetadata("/pricing", "Rarebird Pricing | Prediction Market Signals",
  `Compare free access and Rarebird Unlimited. The ${APP_MONTHLY_PRICE} monthly app plan includes unlimited AI briefs for prediction markets, stocks and crypto.`);

const agentRates = [
  { title: "Empty response", price: PRICE.checkEmpty, description: "No new reports meet the feed’s criteria." },
  { title: "Evidence response", price: PRICE.checkMoved, description: "The feed returns scored reports with sources and dates." },
];

export default function Pricing() {
  const checkout = stripeCheckoutUrl();
  return <PublicPage active="/pricing" className="rb-pricing-page" strip={false}>
    <div className="guide-sky">
      <FlightSky variant="cover" />
      <PageHero eyebrow="Pricing"
        title={checkout ? <>Rarebird Unlimited <span>{APP_MONTHLY_PRICE} a month.</span></>
          : <>Free today. <span>{APP_MONTHLY_PRICE} a month in 2027.</span></>}
        description="Track developing stories, compare market odds and check the sources behind each signal." />
    </div>

    <PageSection id="openings" aria-label="App pricing" className="rb-price-section">
      <div className="rb-price-grid rb-app-plans">
        <article className="rb-price-card">
          <header><h2>{checkout ? "Rarebird" : "Early access"}</h2><span className="rb-price-badge">No card needed</span></header>
          <p className="rb-price-amount"><strong>Free</strong></p>
          <ul className="rb-price-list">
            <li><Check aria-hidden="true" />Browse signals and market odds.</li>
            <li><Check aria-hidden="true" />Save and share discoveries.</li>
            <li><Check aria-hidden="true" />Open AI briefs within a shared daily allowance.</li>
          </ul>
          <PageButton href="/app">Explore signals</PageButton>
        </article>
        <article className="rb-price-card rb-price-unlimited">
          <header><h2>Rarebird Unlimited</h2><span className="rb-price-badge">{checkout ? "Monthly" : "Starting in 2027"}</span></header>
          <p className="rb-price-amount"><strong>{APP_MONTHLY_PRICE}</strong> <span>per month</span></p>
          <ul className="rb-price-list">
            <li><Check aria-hidden="true" />Everything in the free plan.</li>
            <li><Check aria-hidden="true" />Unlimited app usage, including AI briefs.</li>
            <li><Check aria-hidden="true" />Research across prediction markets, stocks and crypto.</li>
          </ul>
          {checkout ? <PageButton href={checkout} rel="noreferrer">Subscribe with Stripe</PageButton> :
            <p className="rb-price-note">Billing is not enabled. We plan to open Stripe checkout in 2027.</p>}
        </article>
      </div>
    </PageSection>

    <PageSection id="agents" aria-labelledby="agent-pricing-title" className="rb-price-section">
      <details className="rb-agent-rates">
        <summary id="agent-pricing-title">Developer pricing <ChevronDown size={18} aria-hidden="true" /></summary>
        <p>API and MCP access is separate from the app. Reads are free during early access. These are planned rates, not active charges.</p>
        <div className="rb-price-grid">
          {agentRates.map(({ title, price, description }) => <article key={title} className="rb-price-card">
            <h3>{title}</h3>
            <p className="rb-price-amount"><strong>${price / MICRO_PER_DOLLAR}</strong> <span>per request</span></p>
            <p className="rb-price-sub">Planned · ${(price * 1000 / MICRO_PER_DOLLAR).toFixed(2)} per 1,000 requests</p>
            <p className="rb-price-note">{description}</p>
          </article>)}
        </div>
        <PageButton href="/docs/quickstart" variant="text">Connect an agent</PageButton>
      </details>
    </PageSection>

    <PageSection className="rb-price-faq rb-faq-layout">
      <SectionHeading title="Pricing questions" />
      <PageFAQ items={[
        { question: "What’s in an AI brief?", answer: "A brief explains which reports matter to the question, what remains uncertain and what could change the outlook." },
        { question: "What happens when the daily allowance runs out?", answer: "On the free plan, AI briefs share a daily allowance that resets at midnight UTC. You can still browse signals, read sources and share discoveries." },
        checkout
          ? { question: "Where do I subscribe?", answer: "Choose Subscribe with Stripe to review the monthly price and payment details before confirming." }
          : { question: "Can I subscribe now?", answer: `The ${APP_MONTHLY_PRICE} monthly plan starts in 2027. Early access is free, requires no card and does not start a subscription.` },
      ]} />
    </PageSection>
  </PublicPage>;
}
