import { pageMetadata } from "@/lib/seo";
import { Bot, Braces, Check, Clock3, Code2, Fingerprint, Terminal } from "lucide-react";
import { PublicPage, PageHero, PageButton, PageSection, SectionHeading, CardTray, FeatureCard, InsetPanel, PageFAQ } from "@/components/site/public-page";
import { EARLY_ACCESS_END, PRO_MONTHLY_PRICE } from "@/components/site/access-offer";
import "./pricing.css";

export const metadata = pageMetadata("/pricing", "Pricing & Early Access | Rarebird",
  `Use the app and agent free through ${EARLY_ACCESS_END}. Rarebird Pro is planned at ${PRO_MONTHLY_PRICE} USD per month for both.`);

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
  return <PublicPage active="/pricing" className="rb-pricing-page">
    <PageHero id="pricing-title" eyebrow="Simple access. More room to explore."
      title={<>The app and the agent.<br /><span>One membership.</span></>}
      description="Explore the markets your way. In the workspace, or with the AI assistant you already use."
      note={<><Clock3 size={14} aria-hidden="true" /> Free through {EARLY_ACCESS_END}</>} />

    <PageSection className="rb-pricing-plans" aria-label="Current access and planned membership">
      <CardTray columns={2}>
        <InsetPanel>
          <article className="rb-pricing-plan" id="today" aria-labelledby="early-title">
            <div className="rb-pricing-plan-heading"><span>Start exploring</span><span className="rb-pricing-badge is-current">Available today</span></div>
            <h2 id="early-title">Early access</h2>
            <p className="rb-pricing-plan-intro">Get to know Rarebird. Follow a question.<br />{" "}See where the evidence takes you.</p>
            <p className="rb-pricing-price"><strong>$0</strong><span>during early access</span></p>
            <p className="rb-pricing-price-note">App and agent free through {EARLY_ACCESS_END}.</p>
            <PageButton className="rb-pricing-plan-cta" href="/app/stocks">Open the app</PageButton>
            <ul className="rb-pricing-feature-list">
              <li><Check size={16} aria-hidden="true" />Stock and crypto workspace</li>
              <li><Check size={16} aria-hidden="true" />Source-linked reporting and market observations</li>
              <li><Check size={16} aria-hidden="true" />Public evidence reads over MCP and REST</li>
              <li><Check size={16} aria-hidden="true" />Compatible AI assistant connections</li>
            </ul>
            <PageButton className="rb-pricing-secondary" variant="text" href="/docs/quickstart">Connect your agent</PageButton>
          </article>
        </InsetPanel>
        <InsetPanel>
          <article className="rb-pricing-plan rb-pricing-plan-pro" id="later" aria-labelledby="pro-title">
            <div className="rb-pricing-plan-heading"><span>Keep going</span><span className="rb-pricing-badge">Planned membership</span></div>
            <h2 id="pro-title">Rarebird Pro</h2>
            <p className="rb-pricing-plan-intro">One membership for the app and the agent.<br />{" "}One connected way to explore the markets.</p>
            <p className="rb-pricing-price"><strong>{PRO_MONTHLY_PRICE}</strong><span>USD / month</span></p>
            <p className="rb-pricing-price-note">Planned price after early access.</p>
            <div className="rb-pricing-planned-label"><Clock3 size={16} aria-hidden="true" />Coming after early access</div>
            <ul className="rb-pricing-feature-list">
              <li><Check size={16} aria-hidden="true" />The Rarebird app and agent together</li>
              <li><Check size={16} aria-hidden="true" />Stock and crypto research</li>
              <li><Check size={16} aria-hidden="true" />Original sources and market context</li>
              <li><Check size={16} aria-hidden="true" />Connected assistant workflows</li>
            </ul>
            <p className="rb-pricing-plan-foot">Paid membership checkout is not available yet.</p>
          </article>
        </InsetPanel>
      </CardTray>
    </PageSection>

    <PageSection aria-labelledby="included-title">
      <SectionHeading id="included-title" eyebrow="Two ways in. The same evidence." title={<>Explore in the app.<br /><span>Go further with your agent.</span></>} />
      <CardTray columns={3}>{INCLUDED.map((item, index) => <FeatureCard key={item.title} eyebrow={`0${index + 1}`} icon={<item.icon size={28} aria-hidden="true" />} title={item.title} description={item.description} />)}</CardTray>
    </PageSection>

    <PageSection className="rb-pricing-developers" aria-labelledby="developer-access">
      <div>
        <SectionHeading id="developer-access" eyebrow="For the builders" title={<>Bring your<br /><span>own workflow.</span></>} description="Public MCP and REST reads are free during early access. Need a REST key? Try the separate seven-day evaluation, with up to $6 in usage credit." />
        <div className="rb-pricing-developer-actions"><PageButton href="/docs/connect" variant="secondary"><Code2 size={16} aria-hidden="true" />Integration guide</PageButton><PageButton href="/keys" variant="text">REST trial details</PageButton></div>
      </div>
      <InsetPanel className="rb-pricing-credit-note"><Braces size={40} strokeWidth={1.25} aria-hidden="true" /><h3>Separate by design.</h3><p>Jev model requests use separate TypeSafe provider credits.</p><p>A bundled prediction allowance has not been announced. See the developer guide for the current experimental engine and its limits.</p><PageButton href="/docs/connect#jev-predictions" variant="text">Read the Jev guide</PageButton></InsetPanel>
    </PageSection>

    <PageSection className="rb-faq-layout" aria-labelledby="pricing-questions-title">
      <SectionHeading id="pricing-questions-title" eyebrow="A few useful details" title={<>Good questions.<br /><span>Clear answers.</span></>} />
      <PageFAQ items={QUESTIONS} />
    </PageSection>
  </PublicPage>;
}
