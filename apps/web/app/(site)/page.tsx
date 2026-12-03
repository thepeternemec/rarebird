import { redirect } from "next/navigation";
import { legacyMarketDestination } from "@/lib/legacy-market-link";
import { ArrowRight, ArrowUpRight, Braces, ChartNoAxesCombined, Check, Cpu, Fingerprint, GitFork, Newspaper, ShieldCheck } from "lucide-react";
import { PublicPage, PageHero, PageButton, PageSection, SectionHeading, CardTray, FeatureCard, TerminalPanel, PageFAQ } from "@/components/site/public-page";
import MarketIntelligencePreview from "@/components/site/event-flow-preview";
import ResearchQuestion from "@/components/site/research-question";
import HomeWorkflow from "@/components/site/home-workflow";
import LandingNarrative from "@/components/site/enterprise-landing/landing-narrative";
import SiteFooter from "@/components/site/site-footer";
import CopyButton from "@/components/site/copy-button";
import { RAREBIRD_MCP_URL } from "@/components/site/connection-details";
import "./rarebird-home.css";

const TITLE = "Rarebird — Eyes on the markets. Built for agents.";
const DESCRIPTION = "Financial-market intelligence for autonomous agents. We're developing real-time stock and crypto screening with market data, news, predictive models and type-safe AI.";
const REPO = "https://github.com/thepeternemec/rarebird";

export const metadata = {
  title: TITLE, description: DESCRIPTION, alternates: { canonical: "/" },
  openGraph: { title: TITLE, description: DESCRIPTION, url: "/", siteName: "Rarebird", type: "website" },
  twitter: { card: "summary_large_image", title: TITLE, description: DESCRIPTION },
};

const FEATURES = [
  { icon: ChartNoAxesCombined, title: "Screen the markets", description: "Identify developing stock setups with measured market conditions. Explore crypto observations as we build toward broader cross-asset screening.", href: "/docs/connect#stock-screener", action: "Explore screening" },
  { icon: Newspaper, title: "Ground it in evidence", description: "Bring market data and news together. Keep original sources, asset identities and observation times attached—not buried behind an answer.", href: "/docs/data", action: "See coverage" },
  { icon: Fingerprint, title: "Make uncertainty explicit", description: "Inspect model probabilities, missing inputs and data freshness. Stock setups carry expiry and lifecycle state, so agents can check whether they still apply.", href: "/docs/connect#asset-engine", action: "Inspect the models" },
  { icon: Braces, title: "Build agent workflows", description: "Use structured schemas and validated inputs and outputs through MCP and REST. Let your agent apply explicit rules instead of parsing free-form prose.", href: "/docs/quickstart", action: "Connect your agent" },
];

const QUESTIONS = [
  { question: "What are you building?", answer: "Rarebird is an AI-powered platform that gives autonomous agents eyes on the financial markets. We're developing a real-time screening engine to identify emerging opportunities across stocks and crypto, backed by market data, news and predictive models. The goal is more reliable agents in real-world financial applications." },
  { question: "What can I use today?", answer: <>Connect through <a href="/docs/quickstart">MCP</a> or REST for source-linked news and market observations. Inspect deterministic <a href="/docs/connect#stock-screener">stock setups</a> with evidence, lifecycle state and expiry, where market-data coverage is available. TypeSafe headline identity and relevance judgments are available in the <a href="/app/engine">manual engine</a>. Broader predictive screening across stocks and crypto is in development.</> },
  { question: "What does type-safe AI mean here?", answer: "Structured schemas and runtime validation define what an agent can send and receive. TypeSafe AI's Jev supplies explicit probabilities for semantic judgments, while Rarebird preserves source evidence and model provenance. Valid structure makes outputs easier to use programmatically; it does not make a model's judgment automatically correct." },
  { question: "What does a signal contain?", answer: "Our signal design centers on a defined structure, supporting data, confidence and an expiration time. Today's contracts differ: stock setups include evidence, status and expiry; TypeSafe headline judgments include semantic probabilities and scoring provenance, not a trade-signal confidence score. Agents should follow each endpoint's contract and treat missing or stale inputs explicitly." },
  { question: "Are these predictions or trading instructions?", answer: "Current stock screening measures observed market conditions. Current TypeSafe probabilities describe headline identity, relevance and relationships—not future returns. Predictive screening is a development direction, not a live price-forecasting claim. Rarebird does not place trades or guarantee opportunities will be profitable." },
  { question: "Can anyone build on Rarebird?", answer: <>Yes. Rarebird's integration code is open source under the MIT license. Explore the <a href={REPO}>repository</a>, connect an agent, contribute a data source or help evaluate model reliability. We are building the foundation in public.</> },
];

export default async function Home({ searchParams }: { searchParams: Promise<{ beat?: string; market?: string }> }) {
  const { beat, market } = await searchParams;
  if (typeof beat === "string" || typeof market === "string") redirect(legacyMarketDestination(beat, market));

  return <PublicPage active="/" className="rb-home rb-landing" skipTo="home-title"
    footer={<SiteFooter landing compact description="Eyes on the financial markets. Built for autonomous agents." />}>
      <PageHero id="home-title" className="rb-home-hero" eyebrow="Financial intelligence for autonomous agents"
        title={<>Eyes on the markets.<br />Built for agents.</>}
        description="Rarebird gives autonomous agents eyes on the financial markets. We’re developing a real-time screening engine to identify emerging opportunities across stocks and crypto—backed by market data, news and predictive models."
        actions={<><PageButton href="/docs/quickstart">Connect your agent</PageButton><PageButton href="/app/stocks" variant="secondary">Explore the markets</PageButton></>}
        note={<span>Built around TypeSafe AI: structured schemas, validated inputs and outputs, and traceable evidence.</span>} />

      <div className="rb-home-width"><ResearchQuestion /></div>

      <MarketIntelligencePreview />

      <section className="rb-home-foundation rb-home-width" aria-label="The Rarebird foundation">
        <p>Market evidence in. Agent-ready intelligence out.</p>
        <div className="rb-home-foundation-grid">
          <div data-reveal="up"><Newspaper size={27} strokeWidth={1.5} aria-hidden="true" data-float="slow" /><span>Market evidence<small>Market data + news</small></span></div>
          <div data-reveal="up" data-reveal-delay="1"><Cpu size={27} strokeWidth={1.5} aria-hidden="true" data-float="slow" /><span>TypeSafe AI<small>Semantic engine + validation</small></span></div>
          <div data-reveal="up" data-reveal-delay="2"><Braces size={27} strokeWidth={1.5} aria-hidden="true" data-float="slow" /><span>Agent-native access<small>MCP + REST API</small></span></div>
          <div data-reveal="up" data-reveal-delay="3"><GitFork size={27} strokeWidth={1.5} aria-hidden="true" data-float="slow" /><span>Open foundation<small>Open source. MIT licensed.</small></span></div>
        </div>
      </section>

      <section className="rb-home-width rb-home-problem" aria-labelledby="evidence-title">
        <header className="rb-home-section-heading" data-reveal>
          <span className="rb-home-label rb-home-capsule">The idea</span>
          <h2 id="evidence-title">Agents need evidence.<br />Not just an answer.</h2>
          <p>Financial workflows need more than plausible prose. They need the right asset, supporting data, explicit uncertainty and a clear sense of when information stops being useful. Rarebird makes those checks part of the interface.</p>
        </header>
        <LandingNarrative />
      </section>

      <section className="rb-home-width rb-home-section rb-home-engine" id="prediction-engine" aria-labelledby="prediction-title">
        <div className="rb-home-platform-grid">
          <div className="rb-home-platform-copy" data-reveal>
            <span className="rb-home-label rb-home-capsule">From market data to agent workflows</span>
            <div className="rb-home-platform-heading"><h2 id="prediction-title">Structured signals.<br />Traceable decisions.</h2></div>
            <div className="rb-home-platform-description">
              <p>We’re building toward signals with a defined structure, supporting data, confidence and expiration. TypeSafe AI turns source-linked market evidence into inspectable judgments, so agents can validate the response and decide what to do next—without guessing what a paragraph means.</p>
              <a className="rb-home-text-link" href="/docs/connect">Explore the agent interface <ArrowUpRight size={16} aria-hidden="true" /></a>
            </div>
          </div>
          <HomeWorkflow />
        </div>
        <div className="rb-home-engine-note"><ShieldCheck size={17} aria-hidden="true" /><p>Available today: market evidence, deterministic stock screening and TypeSafe AI semantic judgments. Broader predictive screening is in development. Confidence and validity follow each endpoint’s contract; semantic probabilities are not forecasts of returns.</p></div>

        <CardTray columns={4} className="rb-home-feature-tray" aria-label="Market screening, evidence, uncertainty and agent integration" data-reveal="scale">
          {FEATURES.map((feature, index) => <FeatureCard key={feature.title} className="rb-home-feature-cell" eyebrow={`0${index + 1}`}
            icon={<feature.icon size={42} strokeWidth={1.25} aria-hidden="true" />} title={feature.title} description={feature.description} href={feature.href} action={feature.action} />)}
        </CardTray>
      </section>

      <section className="rb-home-width rb-home-section rb-home-connect" id="connect-agent" aria-labelledby="connect-title">
        <div className="rb-home-connect-copy" data-reveal>
          <span className="rb-home-label rb-home-capsule">Built to be used programmatically</span>
          <h2 id="connect-title">Your agent.<br />A view of the markets.</h2>
          <p>Connect through MCP or build directly on the REST API. Give your agent structured market evidence and stock-screening results it can inspect, compare and use in your own decision rules.</p>
          <div className="rb-home-actions"><PageButton href="/docs/quickstart">Connect your agent</PageButton><PageButton href="/docs/connect" variant="secondary">Explore the API</PageButton></div>
          <a className="rb-home-text-link" href="/app/stocks">Prefer to look around first? Open the markets <ArrowRight size={16} aria-hidden="true" /></a>
        </div>
        <TerminalPanel title="Rarebird / MCP connection" className="rb-home-connect-card" action={<Braces size={19} aria-hidden="true" />} data-reveal>
          <div className="rb-home-endpoint">
            <label htmlFor="home-mcp-url">Market intelligence for your agent</label>
            <input id="home-mcp-url" value={RAREBIRD_MCP_URL} readOnly spellCheck={false} aria-describedby="home-endpoint-note" />
            <CopyButton text={RAREBIRD_MCP_URL} label="Copy MCP URL" />
          </div>
          <div className="rb-home-question"><span>A question you can ask today</span><p>“What changed with NVIDIA?<br />Show me the sources and timestamps.”</p></div>
          <div className="rb-home-connect-foot" id="home-endpoint-note"><Check size={15} aria-hidden="true" /><p>Public evidence reads need no account key.<br />Connecting an agent does not enable trading or notifications.</p></div>
        </TerminalPanel>
      </section>

      <section className="rb-home-width rb-home-section rb-home-build" id="build-history" aria-labelledby="build-title">
        <div data-reveal><span className="rb-home-label rb-home-capsule">Building in public</span><h2 id="build-title">More reliable agents.<br />Real-world finance.</h2></div>
        <div className="rb-home-build-copy" data-reveal><p>Help build financial intelligence that agents can use responsibly. Contribute market data, improve schema validation, evaluate model confidence or design an evidence-led workflow.</p><p>Rarebird’s integration code is open source. Broader predictive models, cross-asset screening and confidence calibration are work ahead. Our goal is a dependable foundation—not another opaque answer.</p><div className="rb-home-actions"><PageButton href={REPO} variant="secondary"><GitFork size={16} aria-hidden="true" />Build with us</PageButton><a className="rb-home-text-link" href={REPO + "/blob/main/README.md"}>Explore the project <ArrowUpRight size={15} aria-hidden="true" /></a></div></div>
      </section>

      <PageSection className="rb-faq-layout rb-home-questions" aria-labelledby="questions-title">
        <div data-reveal><SectionHeading id="questions-title" eyebrow="Before you dive in" title={<>Good questions.<br />Clear answers.</>} /><PageButton variant="text" href="/docs">Read the documentation</PageButton></div>
        <PageFAQ items={QUESTIONS} />
      </PageSection>
  </PublicPage>;
}
