import { PRICE, MICRO_PER_DOLLAR, OPENING_PRICE } from "@/lib/pricing";
import { pageMetadata } from "@/lib/seo";
import { Check, Sparkles } from "lucide-react";
import { PublicPage, PageHero, PageButton, PageSection, SectionHeading, PageFAQ } from "@/components/site/public-page";
import "./pricing.css";
const rate = (micro: number) => `$${micro / MICRO_PER_DOLLAR}`;
export const metadata = pageMetadata("/pricing", "Prediction Openings & Feed Pricing | Rarebird",
  "The Rarebird feed is free. One prediction opening is one Jev judgment plus one GPT-6.3 Astra brief. Planned at $0.25; early access openings are free and billing is not enabled.");
export default function Pricing() {
  return <PublicPage active="/pricing" className="rb-pricing-page">
    <PageHero eyebrow="Openings are free in early access" title={<>The feed is free.<br /><span>Opening is the product.</span></>}
      description="Browse stocks, crypto and prediction markets at no cost. When one deserves a closer look, open it: one Jev by TypeSafe AI typed judgment and one GPT-6.3 Astra brief turn the snapshot into a clear, falsifiable read. Billing is not enabled yet; early-access openings are free within a daily allowance."
      actions={<PageButton href="#openings">See the opening price</PageButton>} />
    <PageSection id="openings" aria-labelledby="opening-pricing-title" className="rb-price-section">
      <SectionHeading id="opening-pricing-title" eyebrow="One opening · one price" title={<>Pay for the read.<br /><span>Not the scroll.</span></>} />
      <div className="rb-opening-grid">
        <article className="rb-opening-card">
          <header><span className="rb-price-kind"><Sparkles size={15} aria-hidden="true" /> Prediction opening</span><span className="rb-price-badge">Planned</span></header>
          <p className="rb-price-amount"><strong>{rate(OPENING_PRICE)}</strong><span>per opening</span></p>
          <p className="rb-price-sub">One explicit click. One bounded two-model read. No subscription.</p>
          <ul className="rb-price-list">
            <li><Check size={15} aria-hidden="true" />Jev 1.16 (TypeSafe AI) judges the evidence direction, strength and candidate fit</li>
            <li><Check size={15} aria-hidden="true" />GPT-6.3 Astra writes a concrete thesis, market read, watch list and invalidation</li>
            <li><Check size={15} aria-hidden="true" />Receipts, source line, token counts and typed probabilities on demand</li>
            <li><Check size={15} aria-hidden="true" />Only the named snapshot is used; opening never fetches a new headline or places a trade</li>
          </ul>
        </article>
        <aside className="rb-opening-aside" aria-label="How opening pricing works">
          <span className="rb-opening-free">THE FEED IS ALWAYS FREE</span>
          <h3>Browse first.<br />Open only what matters.</h3>
          <ol>
            <li><span>01</span><div><strong>Read one cross-market feed.</strong><p>Stocks, crypto, Polymarket and Hyperliquid. Ranked by evidence quality, never by an invented win probability.</p></div></li>
            <li><span>02</span><div><strong>Open a prediction.</strong><p>Jev grades the evidence as typed choices, scores and probabilities. Astra turns that into a falsifiable brief.</p></div></li>
            <li><span>03</span><div><strong>You pay only for that opening.</strong><p>Page views, feed refreshes, source links and historical evidence do not consume an opening.</p></div></li>
          </ol>
        </aside>
      </div>
      <div className="rb-opening-actions">
        <PageButton href="/app#openings">Open the prediction feed</PageButton>
        <span>Planned {rate(OPENING_PRICE)} per opening · free early access · fee capped by a daily allowance</span>
      </div>
      <p className="rb-price-free">The {rate(OPENING_PRICE)} opening price is a planned product rate, not an active charge. Billing is not enabled. Today an opening is free until the shared daily allowance is used. A model can be wrong; openings are research, not advice or a guarantee.</p>
    </PageSection>
    <PageSection id="agents" aria-labelledby="agent-pricing-title" className="rb-price-section">
      <SectionHeading id="agent-pricing-title" eyebrow="Optional agent feed rates · planned" title={<>Read the same evidence<br /><span>through the API.</span></>} />
      <div className="rb-price-grid rb-price-grid-compact">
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
      <p className="rb-price-free">App, API and MCP feed reads are free during early access. These are planned rates, not active charges. Billing is not enabled.</p>
      <PageButton href="/docs" variant="secondary">Read the API guide</PageButton>
    </PageSection>
    <PageSection className="rb-price-faq">
      <SectionHeading eyebrow="Questions" title="Before you connect." />
      <PageFAQ items={[
        { question: "Can I connect an agent today?", answer: "Yes. Connect the public MCP endpoint or use the five REST capabilities. No Rarebird account key is needed during early access." },
        { question: "Does reading a finding call a model?", answer: "No. The tools read the same saved evidence as the app. Background Jev scoring is controlled separately by the operator. Only pressing Open prediction calls Jev and GPT-6.3 Astra for a new opening." },
        { question: "What exactly is one opening?", answer: "One opening is one explicit request to turn a named snapshot into a research brief. It uses one Jev typed evidence judgment and one GPT-6.3 Astra synthesis. Re-opening the same visible result does not count again; refreshing the feed does not call either model." },
        { question: "Will I need an account key?", answer: "The snapshot runtime supports public reads without account keys. Future billing and access policies will be announced before paid access starts." },
      ]} />
    </PageSection>
  </PublicPage>;
}
