import { redirect } from "next/navigation";
import { legacyMarketDestination } from "@/lib/legacy-market-link";
import { ArrowRight, ArrowUpRight, Braces, Check, CircleHelp, Cpu, Fingerprint, GitFork, Newspaper, ShieldCheck } from "lucide-react";
import { PublicPage, PageHero, PageButton, PageSection, SectionHeading, CardTray, FeatureCard, TerminalPanel, PageFAQ } from "@/components/site/public-page";
import HomeWorkflow from "@/components/site/home-workflow";
import LandingNarrative from "@/components/site/enterprise-landing/landing-narrative";
import SiteFooter from "@/components/site/site-footer";
import CopyButton from "@/components/site/copy-button";
import { RAREBIRD_MCP_URL } from "@/components/site/connection-details";
import "./rarebird-home.css";

const TITLE = "Rarebird — A prediction engine for markets";
const DESCRIPTION = "Market questions, source evidence and clear probabilities. Explore Rarebird's prediction engine built on TypeSafe AI, alongside stock and crypto news and market data.";
const REPO = "https://github.com/thepeternemec/rarebird";

export const metadata = {
  title: TITLE, description: DESCRIPTION, alternates: { canonical: "/" },
  openGraph: { title: TITLE, description: DESCRIPTION, url: "/", siteName: "Rarebird", type: "website" },
  twitter: { card: "summary_large_image", title: TITLE, description: DESCRIPTION },
};

const FEATURES = [
  { icon: Fingerprint, title: "Keep the sources in view", description: "Original headline links, publishers and timestamps. The evidence stays inspectable, not buried behind an answer.", href: "/app/stocks", action: "Explore the evidence" },
  { icon: GitFork, title: "Give every question a window", description: "One future event. A fixed deadline. Observable yes/no criteria, defined before Jev evaluates the headlines.", href: "/docs/connect#jev-predictions", action: "See the request format" },
  { icon: CircleHelp, title: "Make room for unknowns", description: "Missing or unrelated evidence means no estimate. Experimental probabilities are not validated future-event frequencies.", href: REPO + "/blob/main/docs/PREDICTIONS.md", action: "Read the methodology" },
  { icon: Braces, title: "Build your own workflow", description: "Read news and market evidence over MCP or REST. Make explicit Jev prediction requests through the REST API.", href: "/docs/quickstart", action: "Connect your agent" },
];

const QUESTIONS = [
  { question: "What is Rarebird?", answer: "Rarebird is an open-source prediction engine for markets, built on TypeSafe AI. It brings together a Jev event-prediction backend and source-linked stock and crypto evidence. The first Jev integration evaluates fresh headlines; market-data inputs for Jev are planned." },
  { question: "Can I ask my own prediction question?", answer: <>The <a href="/docs/connect#jev-predictions">Jev REST API</a> accepts a binary future-event question, a time horizon and observable yes/no criteria. It requires operator TypeSafe configuration. The browser question interface and prediction cards are being built; you can explore the existing market workspace today.</> },
  { question: "What does the probability mean?", answer: "It is an experimental model estimate based on the supplied evidence. Future-event accuracy has not been validated for this feed. Missing or unrelated evidence produces no published estimate. Automatic outcome resolution is not connected. Rarebird does not place trades." },
  { question: "Can my agent use Rarebird?", answer: <>Yes. Connect over MCP to read news and market evidence, or use REST. Jev prediction requests currently use REST only. Public evidence reads need no account key. <a href="/docs/quickstart">Connect your agent</a>.</> },
  { question: "Is Rarebird open source?", answer: <>Yes, under the MIT license. Explore the <a href={REPO}>source code</a>, inspect the question definitions and thresholds, or contribute. Populated feeds and live model requests require the relevant provider configuration.</> },
];

export default async function Home({ searchParams }: { searchParams: Promise<{ beat?: string; market?: string }> }) {
  const { beat, market } = await searchParams;
  if (typeof beat === "string" || typeof market === "string") redirect(legacyMarketDestination(beat, market));

  return <PublicPage active="/" className="rb-home rb-landing" skipTo="home-title"
    footer={<SiteFooter landing compact description="Source-linked market evidence. A clearer view of what comes next." />}>
      <PageHero id="home-title" className="rb-home-hero" title="Question what comes next."
        description={<>Experimental predictions. Evidence first.<br className="rb-home-desktop-break" /> Built on TypeSafe AI for stocks and crypto.</>}
        actions={<PageButton href="#prediction-engine">Explore the engine</PageButton>} />

      <section className="rb-home-foundation rb-home-width" aria-label="The Rarebird foundation">
        <p>Built on open evidence. Designed to be inspected.</p>
        <div className="rb-home-foundation-grid">
          <div><Cpu size={27} strokeWidth={1.5} aria-hidden="true" /><span>TypeSafe AI<small>Experimental Jev engine</small></span></div>
          <div><Newspaper size={27} strokeWidth={1.5} aria-hidden="true" /><span>Source-linked news<small>Stocks + crypto</small></span></div>
          <div><Braces size={27} strokeWidth={1.5} aria-hidden="true" /><span>MCP + REST<small>Your agent. Your workflow.</small></span></div>
          <div><GitFork size={27} strokeWidth={1.5} aria-hidden="true" /><span>Open source<small>MIT licensed</small></span></div>
        </div>
      </section>

      <section className="rb-home-width rb-home-problem" aria-labelledby="evidence-title">
        <header className="rb-home-section-heading" data-reveal>
          <span className="rb-home-label rb-home-capsule">The problem</span>
          <h2 id="evidence-title">More information.<br />Not more clarity.</h2>
          <p>Markets don’t lack opinions. What matters is knowing what was reported,<br className="rb-home-desktop-break" /> what is a model judgment, and what is still unknown.</p>
        </header>
        <LandingNarrative />
      </section>

      <section className="rb-home-width rb-home-section rb-home-engine" id="prediction-engine" aria-labelledby="prediction-title">
        <div className="rb-home-platform-grid">
          <div className="rb-home-platform-copy" data-reveal>
            <span className="rb-home-label rb-home-capsule">The engine</span>
            <div className="rb-home-platform-heading"><h2 id="prediction-title">A market question.<br />With the evidence<br />left in view.</h2></div>
            <div className="rb-home-platform-description">
              <p>Define what might happen. Give it a deadline. Let Jev evaluate the headlines through TypeSafe AI, with uncertainty kept visible.</p>
              <a className="rb-home-text-link" href="/docs/connect#jev-predictions">Meet the Jev API <ArrowUpRight size={16} aria-hidden="true" /></a>
            </div>
          </div>
          <HomeWorkflow />
        </div>
        <div className="rb-home-engine-note"><ShieldCheck size={17} aria-hidden="true" /><p>The first Jev integration uses collected headlines, not market-data inputs. Operator TypeSafe configuration is required. Forecast accuracy has not yet been validated.</p></div>

        <CardTray columns={4} className="rb-home-feature-tray" aria-label="What stays with every market question" data-reveal>
          {FEATURES.map((feature, index) => <FeatureCard key={feature.title} className="rb-home-feature-cell" eyebrow={`0${index + 1}`}
            icon={<feature.icon size={42} strokeWidth={1.25} aria-hidden="true" />} title={feature.title} description={feature.description} href={feature.href} action={feature.action} />)}
        </CardTray>
      </section>

      <section className="rb-home-width rb-home-section rb-home-connect" id="connect-agent" aria-labelledby="connect-title">
        <div className="rb-home-connect-copy" data-reveal>
          <span className="rb-home-label rb-home-capsule">Fits your workflow</span>
          <h2 id="connect-title">Your agent.<br />The same evidence.</h2>
          <p>Bring source-linked news and available market observations into a compatible assistant. Keep the asset identity, timestamps and coverage attached.</p>
          <PageButton href="/docs/quickstart">Connect your agent</PageButton>
          <a className="rb-home-text-link" href="/docs/connect#jev-predictions">Building with predictions? Explore Jev REST <ArrowRight size={16} aria-hidden="true" /></a>
        </div>
        <TerminalPanel title="Rarebird / MCP connection" className="rb-home-connect-card" action={<Braces size={19} aria-hidden="true" />} data-reveal>
          <div className="rb-home-endpoint">
            <label htmlFor="home-mcp-url">News and market evidence endpoint</label>
            <input id="home-mcp-url" value={RAREBIRD_MCP_URL} readOnly spellCheck={false} aria-describedby="home-endpoint-note" />
            <CopyButton text={RAREBIRD_MCP_URL} label="Copy MCP URL" />
          </div>
          <div className="rb-home-question"><span>A useful first question</span><p>“What changed with NVIDIA?<br />Show me the sources and timestamps.”</p></div>
          <div className="rb-home-connect-foot" id="home-endpoint-note"><Check size={15} aria-hidden="true" /><p>Public evidence reads need no account key.<br />Jev requests use a separate, operator-configured REST endpoint.</p></div>
        </TerminalPanel>
      </section>

      <section className="rb-home-width rb-home-section rb-home-build" id="build-history" aria-labelledby="build-title">
        <div data-reveal><span className="rb-home-label rb-home-capsule">Built in the open</span><h2 id="build-title">No black box.<br />Look under the hood.</h2></div>
        <div className="rb-home-build-copy" data-reveal><p>Inspect the questions, the thresholds and the code. Help connect better evidence and make future estimates measurable.</p><p>Outcome tracking and calibration evaluation are planned. The source shows what the engine does today—and what it doesn’t.</p><div className="rb-home-actions"><PageButton href={REPO} variant="secondary"><GitFork size={16} aria-hidden="true" />Explore GitHub</PageButton><a className="rb-home-text-link" href={REPO + "/blob/main/docs/PREDICTIONS.md"}>Engine methodology <ArrowUpRight size={15} aria-hidden="true" /></a></div></div>
      </section>

      <PageSection className="rb-faq-layout rb-home-questions" aria-labelledby="questions-title">
        <div data-reveal><SectionHeading id="questions-title" eyebrow="Before you dive in" title={<>Good questions.<br />Clear answers.</>} /><PageButton variant="text" href="/faq">More about Rarebird</PageButton></div>
        <PageFAQ items={QUESTIONS} />
      </PageSection>
  </PublicPage>;
}
