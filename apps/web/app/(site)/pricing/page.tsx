import { ArrowRight, ArrowUpRight, Bot, Braces, Check, ChevronDown, Clock3, Code2, Fingerprint, Terminal } from "lucide-react";
import HomeNavigation from "@/components/site/home-navigation";
import SiteFooter from "@/components/site/site-footer";
import { BrandWordmark } from "@/components/site/brand-mark";
import { EARLY_ACCESS_END, PRO_MONTHLY_PRICE } from "@/components/site/access-offer";
import "../rarebird-home.css";
import "./pricing.css";

export const metadata = {
  title: "Pricing | Rarebird",
  description: `Use the app and agent free through ${EARLY_ACCESS_END}. Rarebird Pro is planned at ${PRO_MONTHLY_PRICE} USD per month for both.`,
  alternates: { canonical: "/pricing" },
};

const INCLUDED = [
  { icon: Terminal, title: "The market workspace", description: "Explore stock and crypto prices, recent reporting and the original source evidence." },
  { icon: Bot, title: "Your connected assistant", description: "Bring the same news and market evidence into a compatible AI assistant over MCP." },
  { icon: Fingerprint, title: "The context behind it", description: "Keep sources, timestamps, coverage and uncertainty alongside the information you use." },
];
const QUESTIONS = [
  { question: "What can I use for free today?", answer: `The Rarebird app and agent are free through ${EARLY_ACCESS_END}. Explore the workspace or connect a compatible assistant. Public MCP and REST evidence reads do not require an account key.` },
  { question: "When does the Pro price apply?", answer: `${PRO_MONTHLY_PRICE} USD per month is the planned price after early access for the app and agent together. Paid membership checkout is not available yet.` },
  { question: "Do I need a developer key?", answer: "Public MCP and REST reads are available without an account key during early access. The optional keyed REST evaluation is separate: seven days with up to $6 in usage credit." },
  { question: "Are Jev model credits included?", answer: "Jev model requests consume separate TypeSafe provider credits. A bundled prediction allowance has not been announced. See the developer guide for the current experimental engine and its limits." },
];

export default function Pricing() {
  return <>
    <HomeNavigation active="/pricing" contentId="pricing-title" />
    <main className="rb-home rb-pricing-page">
      <section className="rb-pricing-hero" aria-labelledby="pricing-title">
        <div className="rb-home-width">
          <span className="rb-home-announcement"><span className="rb-home-status-dot" /> Simple access. More room to explore.</span>
          <h1 id="pricing-title" tabIndex={-1}>The app and the agent.<br /><span>One membership.</span></h1>
          <p className="rb-home-lede">Explore the markets your way.<br className="rb-home-desktop-break" /> In the workspace, or with the AI assistant you already use.</p>
          <p className="rb-pricing-early-note"><Clock3 size={14} aria-hidden="true" /> Free through {EARLY_ACCESS_END}</p>
        </div>
      </section>

      <section className="rb-home-width rb-pricing-plans" aria-label="Current access and planned membership">
        <article className="rb-pricing-plan" id="today" aria-labelledby="early-title">
          <div className="rb-pricing-plan-heading"><span className="rb-home-label">Start exploring</span><span className="rb-pricing-badge">Available today</span></div>
          <h2 id="early-title">Early access</h2>
          <p className="rb-pricing-plan-intro">Get to know Rarebird. Follow a question.<br /> See where the evidence takes you.</p>
          <p className="rb-pricing-price"><strong>$0</strong><span>during early access</span></p>
          <p className="rb-pricing-price-note">App and agent free through {EARLY_ACCESS_END}.</p>
          <a className="rb-home-button rb-pricing-plan-cta" href="/app/stocks">Open the app <ArrowUpRight size={16} aria-hidden="true" /></a>
          <ul className="rb-pricing-feature-list">
            <li><Check size={16} aria-hidden="true" />Stock and crypto workspace</li>
            <li><Check size={16} aria-hidden="true" />Source-linked reporting and market observations</li>
            <li><Check size={16} aria-hidden="true" />Public evidence reads over MCP and REST</li>
            <li><Check size={16} aria-hidden="true" />Compatible AI assistant connections</li>
          </ul>
          <a className="rb-home-text-link rb-pricing-secondary" href="/docs/quickstart">Connect your agent <ArrowRight size={15} aria-hidden="true" /></a>
        </article>

        <article className="rb-pricing-plan rb-pricing-plan-pro" id="later" aria-labelledby="pro-title">
          <div className="rb-pricing-plan-heading"><span className="rb-home-label">Keep going</span><span className="rb-pricing-badge">Planned membership</span></div>
          <h2 id="pro-title">Rarebird Pro</h2>
          <p className="rb-pricing-plan-intro">One membership for the app and the agent.<br /> One connected way to explore the markets.</p>
          <p className="rb-pricing-price"><strong>{PRO_MONTHLY_PRICE}</strong><span>USD / month</span></p>
          <p className="rb-pricing-price-note">Planned price after early access.</p>
          <div className="rb-pricing-planned-label"><Clock3 size={16} aria-hidden="true" /> Coming after early access</div>
          <ul className="rb-pricing-feature-list">
            <li><Check size={16} aria-hidden="true" />The Rarebird app and agent together</li>
            <li><Check size={16} aria-hidden="true" />Stock and crypto research</li>
            <li><Check size={16} aria-hidden="true" />Original sources and market context</li>
            <li><Check size={16} aria-hidden="true" />Connected assistant workflows</li>
          </ul>
          <p className="rb-pricing-plan-foot">Paid membership checkout is not available yet.</p>
        </article>
      </section>

      <section className="rb-home-width rb-pricing-included" aria-labelledby="included-title">
        <header><span className="rb-home-label">Two ways in. The same evidence.</span><h2 id="included-title">Explore in the app.<br /><span>Go further with your agent.</span></h2></header>
        <div className="rb-pricing-included-grid">{INCLUDED.map(item => <article key={item.title}><span className="rb-pricing-feature-icon"><item.icon size={25} strokeWidth={1.5} aria-hidden="true" /></span><h3>{item.title}</h3><p>{item.description}</p></article>)}</div>
      </section>

      <section className="rb-home-width rb-pricing-developers" aria-labelledby="developer-access">
        <div className="rb-pricing-developer-icon" aria-hidden="true"><Braces size={37} strokeWidth={1.3} /></div>
        <div><span className="rb-home-label">For the builders</span><h2 id="developer-access">Bring your own workflow.</h2><p>Public MCP and REST reads are free during early access. Need a REST key? Try the separate seven-day evaluation, with up to $6 in usage credit.</p><p className="rb-pricing-provider-note">Jev model requests use separate TypeSafe provider credits.</p></div>
        <div className="rb-pricing-developer-actions"><a className="rb-home-button rb-home-button-secondary" href="/docs/connect"><Code2 size={16} aria-hidden="true" /> Integration guide <ArrowUpRight size={15} aria-hidden="true" /></a><a className="rb-home-text-link" href="/keys">REST trial details <ArrowRight size={15} aria-hidden="true" /></a></div>
      </section>

      <section className="rb-home-section rb-home-width rb-home-questions rb-pricing-questions" aria-labelledby="pricing-questions-title"><header><span className="rb-home-label">A few useful details</span><h2 id="pricing-questions-title">Good questions.<br /><span>Clear answers.</span></h2></header><div>{QUESTIONS.map(item => <details key={item.question}><summary>{item.question}<ChevronDown size={18} aria-hidden="true" /></summary><p>{item.answer}</p></details>)}</div></section>

      <section className="rb-pricing-closing" aria-labelledby="pricing-closing-title"><div className="rb-home-width"><span className="rb-home-label">Start with a question</span><h2 id="pricing-closing-title">The markets are moving.<br />Take a closer look.</h2><a className="rb-home-button" href="/app/stocks">Explore Rarebird <ArrowUpRight size={16} aria-hidden="true" /></a><div className="rb-home-closing-wordmark" aria-hidden="true"><BrandWordmark width={654} /></div></div></section>
    </main>
    <SiteFooter description="Market questions. Evidence. Clear probabilities." />
  </>;
}
