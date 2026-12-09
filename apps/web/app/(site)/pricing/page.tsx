import { PRICE, MICRO_PER_DOLLAR, TRIAL_MICRO } from "@rarebird/db";
import { pageMetadata } from "@/lib/seo";
import { Bot, Braces, Check, Clock3, Code2, Fingerprint, Terminal } from "lucide-react";
import { PublicPage, PageHero, PageButton, PageSection, SectionHeading, CardTray, FeatureCard, InsetPanel, PageFAQ } from "@/components/site/public-page";
import { EARLY_ACCESS_END, PRO_MONTHLY_PRICE } from "@/components/site/access-offer";
import "./pricing.css";

const rate = (micro: number) => new Intl.NumberFormat("en-US", { style: "currency", currency: "USD", minimumFractionDigits: 0, maximumFractionDigits: 6 }).format(micro / MICRO_PER_DOLLAR);
const dollars = (micro: number) => new Intl.NumberFormat("en-US", { style: "currency", currency: "USD" }).format(micro / MICRO_PER_DOLLAR);
const count = (n: number) => n.toLocaleString("en-US");
const emptyRate = rate(PRICE.checkEmpty), evidenceRate = rate(PRICE.checkMoved);
export const metadata = pageMetadata("/pricing", "Pricing & Agent API Rates | Rarebird",
  `Explore Rarebird free through ${EARLY_ACCESS_END}. Metered REST feed requests cost ${emptyRate} when empty or ${evidenceRate} with evidence. Pro membership is planned at ${PRO_MONTHLY_PRICE}/month.`);

const INCLUDED = [
  { icon: Terminal, title: "The market workspace", description: "Explore stock and crypto prices, recent reporting and the original source evidence." },
  { icon: Bot, title: "Your connected assistant", description: "Bring the same news and market evidence into a compatible AI assistant over MCP." },
  { icon: Fingerprint, title: "The context behind it", description: "Keep sources, timestamps, coverage and uncertainty alongside the information you use." },
];
const QUESTIONS = [
  { question: "What can I use for free today?", answer: `The Rarebird app and agent are free through ${EARLY_ACCESS_END}. Explore the workspace or connect a compatible assistant. Public MCP and REST evidence reads do not require an account key.` },
  { question: "When does the Pro price apply?", answer: `${PRO_MONTHLY_PRICE} USD per month is the planned price after early access for the app and agent together. Paid membership checkout is not available yet.` },
  { question: "Do I need a developer key?", answer: "Public MCP and REST reads are available without an account key during early access. The optional keyed REST evaluation is separate: seven days with up to $6 in usage credit." },
  { question: "What does one agent request cost?", answer: `For account-linked REST keys, a feed response with no results costs ${emptyRate}; a response with one or more evidence items costs ${evidenceRate}. Prices are per request, not per article. Each additional page or later feed check is another request. Public MCP access and REST reads without a key remain free during early access.` },
  { question: "Do all five agent tools have a usage charge?", answer: "No. The listed usage rates apply to the metered REST feed. Search, attention, asset overviews and research currently have no usage charge. Account-linked keys still follow their trial, credit and rate-limit rules. Public MCP tool calls are not metered today." },
  { question: "Are Jev model credits included?", answer: "Background Jev scoring uses separate TypeSafe provider credits. Reading a saved finding does not trigger a new model call. Your assistant’s own subscription or model usage is separate from Rarebird access." },
];

export default function Pricing() {
  return <PublicPage active="/pricing" className="rb-pricing-page">
    <PageHero id="pricing-title" eyebrow="Simple access. More room to explore."
      title={<>The app and the agent.<br /><span>One membership.</span></>}
      description="Explore the markets your way. In the workspace, or with the AI assistant you already use."
      actions={<PageButton href="#agents" variant="secondary"><Bot size={16} aria-hidden="true" />Agent request rates</PageButton>}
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

    <PageSection className="rb-agent-pricing" id="agents" aria-labelledby="agent-pricing-title">
      <SectionHeading id="agent-pricing-title" eyebrow="For autonomous agents" title={<>Intelligence by<br /><span>the request.</span></>} description="Connect over MCP, or use an account-linked REST key for metered feed access. Know what each response costs before you build." />
      <div className="rb-agent-pricing-grid">
        <article className="rb-agent-price-card" aria-labelledby="agent-public-title">
          <div className="rb-agent-price-kind"><Bot size={20} aria-hidden="true" /><span>Public MCP</span><span className="rb-pricing-badge">Early access</span></div>
          <h3 id="agent-public-title">Connect your assistant</h3>
          <p>Search assets, discover market attention and read saved intelligence with a compatible AI agent.</p>
          <div className="rb-agent-price-amount"><strong>$0</strong><span>per request</span></div>
          <p className="rb-agent-price-example">Free through {EARLY_ACCESS_END}.</p>
          <PageButton href="/docs/quickstart" variant="text">Connect over MCP</PageButton>
        </article>
        <article className="rb-agent-price-card" aria-labelledby="agent-empty-title">
          <div className="rb-agent-price-kind"><Braces size={20} aria-hidden="true" /><span>Metered REST feed</span></div>
          <h3 id="agent-empty-title">Check for new evidence</h3>
          <p>A feed request that returns no evidence items. Keep checking without paying the full evidence-response rate.</p>
          <div className="rb-agent-price-amount"><strong>{emptyRate}</strong><span>per empty response</span></div>
          <p className="rb-agent-price-example">{dollars(PRICE.checkEmpty * 1000)} per 1,000 requests</p>
          <code>GET /api/v3/feed</code>
        </article>
        <article className="rb-agent-price-card" aria-labelledby="agent-evidence-title">
          <div className="rb-agent-price-kind"><Fingerprint size={20} aria-hidden="true" /><span>Metered REST feed</span></div>
          <h3 id="agent-evidence-title">Receive useful evidence</h3>
          <p>A feed response containing one or more accepted reports, with original sources, timestamps and TypeSafe judgments.</p>
          <div className="rb-agent-price-amount"><strong>{evidenceRate}</strong><span>per evidence response</span></div>
          <p className="rb-agent-price-example">{dollars(PRICE.checkMoved * 1000)} per 1,000 requests</p>
          <code>GET /api/v3/feed</code>
        </article>
      </div>
      <div className="rb-agent-pricing-summary">
        <div><h3>One request. A clear cost.</h3><p>900 empty checks + 100 evidence responses = <strong>{dollars(900 * PRICE.checkEmpty + 100 * PRICE.checkMoved)}</strong> in usage credit. Prices are in USD, per response page, rather than per article.</p><p>REST reads without a key remain free during early access. Keyed feed rates apply to account-linked REST requests; MCP tool calls are not metered today.</p></div>
        <div className="rb-agent-pricing-trial"><span>Seven-day REST evaluation</span><strong>{rate(TRIAL_MICRO)} in usage credit</strong><p>Enough for {count(TRIAL_MICRO / PRICE.checkEmpty)} empty feed checks or {count(TRIAL_MICRO / PRICE.checkMoved)} evidence responses, if used entirely at one rate within the trial.</p><PageButton href="/keys" variant="secondary">REST trial details</PageButton></div>
      </div>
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
      <InsetPanel className="rb-pricing-credit-note"><Braces size={40} strokeWidth={1.25} aria-hidden="true" /><h3>Read the intelligence.</h3><p>Feed requests read saved evidence and TypeSafe judgments. They do not run a new model call.</p><p>Sources, timestamps, coverage and uncertainty stay attached, so your agent can decide what deserves a closer look.</p><PageButton href="/docs/intelligence" variant="text">How the intelligence works</PageButton></InsetPanel>
    </PageSection>

    <PageSection className="rb-faq-layout" aria-labelledby="pricing-questions-title">
      <SectionHeading id="pricing-questions-title" eyebrow="A few useful details" title={<>Good questions.<br /><span>Clear answers.</span></>} />
      <PageFAQ items={QUESTIONS} />
    </PageSection>
  </PublicPage>;
}
