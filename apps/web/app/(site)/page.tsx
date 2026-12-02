import { redirect } from "next/navigation";
import { legacyMarketDestination } from "@/lib/legacy-market-link";
import { ArrowRight, ArrowUpRight, Braces, Check, Cpu, Fingerprint, GitFork, MessageSquare, Newspaper, ShieldCheck } from "lucide-react";
import { PublicPage, PageHero, PageButton, PageSection, SectionHeading, CardTray, FeatureCard, TerminalPanel, PageFAQ } from "@/components/site/public-page";
import HomeWorkflow from "@/components/site/home-workflow";
import LandingNarrative from "@/components/site/enterprise-landing/landing-narrative";
import SiteFooter from "@/components/site/site-footer";
import CopyButton from "@/components/site/copy-button";
import { RAREBIRD_MCP_URL } from "@/components/site/connection-details";
import "./rarebird-home.css";

const TITLE = "Rarebird — Real-world questions. Built on TypeSafe AI.";
const DESCRIPTION = "Real-world feeds, starting with stocks and crypto. Research today; experimental TypeSafe AI predictions via REST, with source links. App and agent prediction interfaces are planned.";
const REPO = "https://github.com/thepeternemec/rarebird";

export const metadata = {
  title: TITLE, description: DESCRIPTION, alternates: { canonical: "/" },
  openGraph: { title: TITLE, description: DESCRIPTION, url: "/", siteName: "Rarebird", type: "website" },
  twitter: { card: "summary_large_image", title: TITLE, description: DESCRIPTION },
};

const FEATURES = [
  { icon: Newspaper, title: "Collect real-world feeds", description: "Start with stock and crypto news and available market observations. Keep source links, publishers and timestamps attached. Broader feeds are planned.", href: "/docs/data", action: "See today’s coverage" },
  { icon: MessageSquare, title: "Ask a clear question", description: "One future event. A deadline. Observable yes/no criteria. An explicit prediction request asks TypeSafe AI to evaluate fresh collected headlines.", href: "/docs/connect#jev-predictions", action: "See how predictions work" },
  { icon: Fingerprint, title: "Explore probability + sources", description: "Read an experimental estimate alongside the supplied headline evidence and its limits. Missing or unrelated evidence means no published estimate.", href: REPO + "/blob/main/docs/PREDICTIONS.md", action: "Understand the estimate" },
  { icon: Braces, title: "Choose your own workflow", description: "Research in the app or with your agent today. We’re building toward predictions in both; current prediction requests use the REST API.", href: "/docs/quickstart", action: "Connect your agent" },
];

const QUESTIONS = [
  { question: "What are you building?", answer: "Rarebird is an open project built on TypeSafe AI. The goal is to collect real-world information from data feeds, let anyone ask a question in the app or through an agent, and return an experimental probability with source links. We’re starting with stock and crypto news, not claiming every kind of real-world coverage today." },
  { question: "What can I use today?", answer: <>Explore source-linked stock and crypto research in the <a href="/app/stocks">app</a> or connect a compatible agent over MCP. Experimental predictions are available through the <a href="/docs/connect#jev-predictions">Jev REST API</a>, with operator TypeSafe configuration and separate provider credits. App and agent prediction interfaces are planned.</> },
  { question: "How does TypeSafe AI use the feeds?", answer: "For an explicit Jev prediction request, Rarebird gathers eligible fresh headlines for the selected assets and sends the question, resolution criteria and bounded source evidence to TypeSafe AI. The response includes an experimental probability when the question and evidence pass eligibility checks. Market-data inputs and broader feeds for predictions are planned; full articles are not supplied." },
  { question: "What does the probability mean?", answer: "It is an experimental model estimate based on the supplied evidence, not a fact about the future. Forecast accuracy has not been validated for this feed. Source links show what was supplied, not proof of an outcome. Missing or unrelated evidence produces no published estimate. Automatic outcome resolution is not connected. Rarebird does not place trades." },
  { question: "Can my agent use Rarebird?", answer: <>Yes. Use MCP or REST for news, market evidence and question-driven research. Public evidence reads need no account key. Prediction requests currently use REST only and require operator TypeSafe configuration; there is no prediction MCP tool yet. <a href="/docs/quickstart">Connect your agent</a>.</> },
  { question: "Can anyone build on Rarebird?", answer: <>Yes. Rarebird’s integration code is open source under the MIT license. Explore the <a href={REPO}>project</a>, improve a feed, inspect how TypeSafe AI is used, or help shape the app and agent experience. Live feeds need their provider configuration; prediction requests send evidence to TypeSafe and consume separate provider credits.</> },
];

export default async function Home({ searchParams }: { searchParams: Promise<{ beat?: string; market?: string }> }) {
  const { beat, market } = await searchParams;
  if (typeof beat === "string" || typeof market === "string") redirect(legacyMarketDestination(beat, market));

  return <PublicPage active="/" className="rb-home rb-landing" skipTo="home-title"
    footer={<SiteFooter landing compact description="Real-world evidence. Experimental probabilities. Built on TypeSafe AI." />}>
      <PageHero id="home-title" className="rb-home-hero" eyebrow="Built on TypeSafe AI"
        title={<>Real-world questions.<br />Evidence-led predictions.</>}
        description="We’re building Rarebird on TypeSafe AI to connect real-world data feeds with questions about what happens next. The goal: ask in the app or through your agent, and explore a probability with source links."
        actions={<><PageButton href="/app/stocks">Explore the app</PageButton><PageButton href="/docs/quickstart" variant="secondary">Connect your agent</PageButton></>}
        note={<span>Stock and crypto research is available today. Experimental predictions use REST; app and agent prediction interfaces are planned.</span>} />

      <section className="rb-home-foundation rb-home-width" aria-label="The Rarebird foundation">
        <p>Real-world inputs. TypeSafe AI. An open foundation for everyone.</p>
        <div className="rb-home-foundation-grid">
          <div data-reveal="up"><Newspaper size={27} strokeWidth={1.5} aria-hidden="true" data-float="slow" /><span>Real-world feeds<small>News + market observations</small></span></div>
          <div data-reveal="up" data-reveal-delay="1"><Cpu size={27} strokeWidth={1.5} aria-hidden="true" data-float="slow" /><span>TypeSafe AI<small>Experimental Jev predictions</small></span></div>
          <div data-reveal="up" data-reveal-delay="2"><Braces size={27} strokeWidth={1.5} aria-hidden="true" data-float="slow" /><span>App + agents<small>Research in your workflow</small></span></div>
          <div data-reveal="up" data-reveal-delay="3"><GitFork size={27} strokeWidth={1.5} aria-hidden="true" data-float="slow" /><span>Built for everyone<small>Open source. MIT licensed.</small></span></div>
        </div>
      </section>

      <section className="rb-home-width rb-home-problem" aria-labelledby="evidence-title">
        <header className="rb-home-section-heading" data-reveal>
          <span className="rb-home-label rb-home-capsule">The idea</span>
          <h2 id="evidence-title">Collect what’s real.<br />Explore what’s possible.</h2>
          <p>Information arrives as reporting, filings and market observations. Rarebird brings feed collection and TypeSafe AI into one open project—starting with stocks and crypto.</p>
        </header>
        <LandingNarrative />
      </section>

      <section className="rb-home-width rb-home-section rb-home-engine" id="prediction-engine" aria-labelledby="prediction-title">
        <div className="rb-home-platform-grid">
          <div className="rb-home-platform-copy" data-reveal>
            <span className="rb-home-label rb-home-capsule">From feeds to probability</span>
            <div className="rb-home-platform-heading"><h2 id="prediction-title">Your question.<br />TypeSafe AI.<br />The sources, too.</h2></div>
            <div className="rb-home-platform-description">
              <p>Define what might happen and by when. The experimental Jev integration brings collected headlines to TypeSafe AI, then returns an estimate alongside the evidence supplied.</p>
              <a className="rb-home-text-link" href="/docs/connect#jev-predictions">Explore the prediction API <ArrowUpRight size={16} aria-hidden="true" /></a>
            </div>
          </div>
          <HomeWorkflow />
        </div>
        <div className="rb-home-engine-note"><ShieldCheck size={17} aria-hidden="true" /><p>Today’s prediction inputs are collected headlines, not market measurements or full articles. Requests require operator TypeSafe configuration and consume provider credits. Estimates are experimental, forecast accuracy is unvalidated, and automatic outcome resolution is not connected.</p></div>

        <CardTray columns={4} className="rb-home-feature-tray" aria-label="From real-world feeds to questions and probabilities" data-reveal="scale">
          {FEATURES.map((feature, index) => <FeatureCard key={feature.title} className="rb-home-feature-cell" eyebrow={`0${index + 1}`}
            icon={<feature.icon size={42} strokeWidth={1.25} aria-hidden="true" />} title={feature.title} description={feature.description} href={feature.href} action={feature.action} />)}
        </CardTray>
      </section>

      <section className="rb-home-width rb-home-section rb-home-connect" id="connect-agent" aria-labelledby="connect-title">
        <div className="rb-home-connect-copy" data-reveal>
          <span className="rb-home-label rb-home-capsule">Your question. Your way.</span>
          <h2 id="connect-title">In the app.<br />Or with your agent.</h2>
          <p>Start with the same source-linked stock and crypto research in either workflow. We’re building toward a shared prediction experience: ask a question, explore a probability, and follow the evidence behind it.</p>
          <div className="rb-home-actions"><PageButton href="/app/stocks">Explore the app</PageButton><PageButton href="/docs/quickstart" variant="secondary">Connect your agent</PageButton></div>
          <a className="rb-home-text-link" href="/docs/connect#jev-predictions">Predictions today: the experimental REST API <ArrowRight size={16} aria-hidden="true" /></a>
        </div>
        <TerminalPanel title="Rarebird / MCP connection" className="rb-home-connect-card" action={<Braces size={19} aria-hidden="true" />} data-reveal>
          <div className="rb-home-endpoint">
            <label htmlFor="home-mcp-url">News and market evidence endpoint</label>
            <input id="home-mcp-url" value={RAREBIRD_MCP_URL} readOnly spellCheck={false} aria-describedby="home-endpoint-note" />
            <CopyButton text={RAREBIRD_MCP_URL} label="Copy MCP URL" />
          </div>
          <div className="rb-home-question"><span>A question you can ask today</span><p>“What changed with NVIDIA?<br />Show me the sources and timestamps.”</p></div>
          <div className="rb-home-connect-foot" id="home-endpoint-note"><Check size={15} aria-hidden="true" /><p>Public evidence reads need no account key.<br />MCP supports research today; prediction requests use separate REST calls.</p></div>
        </TerminalPanel>
      </section>

      <section className="rb-home-width rb-home-section rb-home-build" id="build-history" aria-labelledby="build-title">
        <div data-reveal><span className="rb-home-label rb-home-capsule">Let’s build it together</span><h2 id="build-title">Built on TypeSafe AI.<br />Built for everyone.</h2></div>
        <div className="rb-home-build-copy" data-reveal><p>For the curious, the builders, and anyone with a question. Help connect better feeds, inspect how TypeSafe AI is used, and shape the app and agent experience.</p><p>Rarebird’s integration code is open source. Broader feeds, prediction interfaces and outcome evaluation are work ahead. Bring your questions—and help make something great.</p><div className="rb-home-actions"><PageButton href={REPO} variant="secondary"><GitFork size={16} aria-hidden="true" />Build with us</PageButton><a className="rb-home-text-link" href={REPO + "/blob/main/docs/PREDICTIONS.md"}>How estimates are made <ArrowUpRight size={15} aria-hidden="true" /></a></div></div>
      </section>

      <PageSection className="rb-faq-layout rb-home-questions" aria-labelledby="questions-title">
        <div data-reveal><SectionHeading id="questions-title" eyebrow="Before you dive in" title={<>Good questions.<br />Clear answers.</>} /><PageButton variant="text" href="/faq">More about Rarebird</PageButton></div>
        <PageFAQ items={QUESTIONS} />
      </PageSection>
  </PublicPage>;
}
