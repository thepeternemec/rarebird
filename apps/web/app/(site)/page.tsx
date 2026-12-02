import { redirect } from "next/navigation";
import { legacyMarketDestination } from "@/lib/legacy-market-link";
import { ArrowRight, ArrowUpRight, Braces, Check, Cpu, Fingerprint, GitFork, MessageSquare, Newspaper, ShieldCheck } from "lucide-react";
import { PublicPage, PageHero, PageButton, PageSection, SectionHeading, CardTray, FeatureCard, TerminalPanel, PageFAQ } from "@/components/site/public-page";
import EventFlowPreview from "@/components/site/event-flow-preview";
import HomeWorkflow from "@/components/site/home-workflow";
import LandingNarrative from "@/components/site/enterprise-landing/landing-narrative";
import SiteFooter from "@/components/site/site-footer";
import CopyButton from "@/components/site/copy-button";
import { RAREBIRD_MCP_URL } from "@/components/site/connection-details";
import "./rarebird-home.css";

const TITLE = "Rarebird — Follow the event. Not the noise.";
const DESCRIPTION = "Follow connected events across stocks and crypto. Original reporting, TypeSafe mapping and duplicate probabilities, transparent coverage and source timelines.";
const REPO = "https://github.com/thepeternemec/rarebird";

export const metadata = {
  title: TITLE, description: DESCRIPTION, alternates: { canonical: "/" },
  openGraph: { title: TITLE, description: DESCRIPTION, url: "/", siteName: "Rarebird", type: "website" },
  twitter: { card: "summary_large_image", title: TITLE, description: DESCRIPTION },
};

const FEATURES = [
  { icon: Newspaper, title: "Collect real-world feeds", description: "Read stock and crypto headlines with original links, publishers and timestamps. Feed membership is a retrieval hint, not proof of identity.", href: "/docs/data", action: "See coverage" },
  { icon: MessageSquare, title: "Follow the event", description: "Explore connected reports across topics. Filter by exact identity and expand the original source timeline without losing related coverage.", href: "/app", action: "Explore Events" },
  { icon: Fingerprint, title: "Inspect the judgments", description: "Inspect asset identity, market relevance, same-event and duplicate probabilities. Keep original headlines, scored times and model provenance attached.", href: "/docs/connect#events", action: "Explore the API" },
  { icon: Braces, title: "Control the workflow", description: "Set acceptance and review thresholds in code. Read feed evidence over MCP and request TypeSafe judgments explicitly through REST.", href: "/docs/quickstart", action: "Connect your agent" },
];

const QUESTIONS = [
  { question: "What are you building?", answer: "Rarebird is an event-first interface to market evidence. It connects stock and crypto reporting across exact topics with TypeSafe probabilities for identity, relevance, same-event relationships and duplicates. These are model-supported candidates, not verified events." },
  { question: "What can I use today?", answer: <>Open <a href="/app">Events</a> to read stored groups and inspect original sources and model judgments. Available results depend on collection and operator-enabled processing. The <a href="/app/engine">manual engine</a>, stock and crypto workspaces remain accessible.</> },
  { question: "How does TypeSafe AI use the feeds?", answer: "Operator-enabled bounded processing evaluates title-to-topic mappings and report pairs. TypeSafe returns separate probabilities for identity, relevance, same event and duplicate coverage. Original sources remain attached. GET reads never call the model; explicit manual evaluations are available in the engine." },
  { question: "What does the probability mean?", answer: "It is a title-level semantic judgment, not a future-price forecast or verification of the report. Rarebird’s acceptance thresholds have not been calibrated against labeled outcomes. Uncertain matches remain visible for review. Source feed identifiers are not rewritten; no notifications or trades are created." },
  { question: "Can my agent use Rarebird?", answer: <>Use MCP for source-linked news and market evidence. The <a href="/docs/connect#asset-engine">asset-engine REST API</a> provides explicit identity and relevance evaluations using the operator’s TypeSafe credits. GET reads never trigger a model call.</> },
  { question: "Can anyone build on Rarebird?", answer: <>Rarebird is open source under the MIT license. Inspect the <a href={REPO}>code</a>, improve feed coverage and help evaluate semantic matching. The old event-prediction and generative research models are retired.</> },
];

export default async function Home({ searchParams }: { searchParams: Promise<{ beat?: string; market?: string }> }) {
  const { beat, market } = await searchParams;
  if (typeof beat === "string" || typeof market === "string") redirect(legacyMarketDestination(beat, market));

  return <PublicPage active="/" className="rb-home rb-landing" skipTo="home-title"
    footer={<SiteFooter landing compact description="Connected events. Original sources. Built on TypeSafe AI." />}>
      <PageHero id="home-title" className="rb-home-hero" eyebrow="Built on TypeSafe AI"
        title={<>Follow the event.<br />Not the noise.</>}
        description="See how reporting connects across stocks and crypto. Explore event groups, trace every original source, and inspect the TypeSafe probabilities behind each connection."
        actions={<><PageButton href="/app">Explore Events</PageButton><PageButton href="/docs/quickstart" variant="secondary">Connect your agent</PageButton></>}
        note={<span>Read stored evidence without starting a model call. Sources, uncertainty and processing coverage stay visible.</span>} />

      <EventFlowPreview />

      <section className="rb-home-foundation rb-home-width" aria-label="The Rarebird foundation">
        <p>Real-world inputs. TypeSafe AI. An open foundation for everyone.</p>
        <div className="rb-home-foundation-grid">
          <div data-reveal="up"><Newspaper size={27} strokeWidth={1.5} aria-hidden="true" data-float="slow" /><span>Real-world feeds<small>News + market observations</small></span></div>
          <div data-reveal="up" data-reveal-delay="1"><Cpu size={27} strokeWidth={1.5} aria-hidden="true" data-float="slow" /><span>TypeSafe AI<small>Typed relationship probabilities</small></span></div>
          <div data-reveal="up" data-reveal-delay="2"><Braces size={27} strokeWidth={1.5} aria-hidden="true" data-float="slow" /><span>App + agents<small>Events in your workflow</small></span></div>
          <div data-reveal="up" data-reveal-delay="3"><GitFork size={27} strokeWidth={1.5} aria-hidden="true" data-float="slow" /><span>Built for everyone<small>Open source. MIT licensed.</small></span></div>
        </div>
      </section>

      <section className="rb-home-width rb-home-problem" aria-labelledby="evidence-title">
        <header className="rb-home-section-heading" data-reveal>
          <span className="rb-home-label rb-home-capsule">The idea</span>
          <h2 id="evidence-title">Many reports.<br />One connected picture.</h2>
          <p>A development can surface in many feeds. Rarebird preserves each original report, maps it to exact topics and separates same-event relationships from duplicate coverage. Model judgments remain inspectable—not disguised as facts.</p>
        </header>
        <LandingNarrative />
      </section>

      <section className="rb-home-width rb-home-section rb-home-engine" id="prediction-engine" aria-labelledby="prediction-title">
        <div className="rb-home-platform-grid">
          <div className="rb-home-platform-copy" data-reveal>
            <span className="rb-home-label rb-home-capsule">From feeds to probability</span>
            <div className="rb-home-platform-heading"><h2 id="prediction-title">Every connection.<br />Open to inspection.</h2></div>
            <div className="rb-home-platform-description">
              <p>Start with an event, not an isolated ticker. Expand its source timeline to inspect asset identity, market relevance, same-event and duplicate probabilities—with model, scored time and request provenance.</p>
              <a className="rb-home-text-link" href="/app">Open the event flow <ArrowUpRight size={16} aria-hidden="true" /></a>
            </div>
          </div>
          <HomeWorkflow />
        </div>
        <div className="rb-home-engine-note"><ShieldCheck size={17} aria-hidden="true" /><p>Probabilities describe semantic relationships, not verified truth or future prices. The event flow reads stored results. Bounded background scoring must be explicitly enabled by an operator; reading this page never enables it. The engine remains available for explicit manual evaluation.</p></div>

        <CardTray columns={4} className="rb-home-feature-tray" aria-label="From real-world feeds to questions and probabilities" data-reveal="scale">
          {FEATURES.map((feature, index) => <FeatureCard key={feature.title} className="rb-home-feature-cell" eyebrow={`0${index + 1}`}
            icon={<feature.icon size={42} strokeWidth={1.25} aria-hidden="true" />} title={feature.title} description={feature.description} href={feature.href} action={feature.action} />)}
        </CardTray>
      </section>

      <section className="rb-home-width rb-home-section rb-home-connect" id="connect-agent" aria-labelledby="connect-title">
        <div className="rb-home-connect-copy" data-reveal>
          <span className="rb-home-label rb-home-capsule">Your question. Your way.</span>
          <h2 id="connect-title">In the app.<br />Or with your agent.</h2>
          <p>Read source-linked evidence in the app or through your agent. Events bring reporting and its stored semantic judgments together; MCP and REST keep the underlying evidence accessible. Manual evaluation remains in the engine.</p>
          <div className="rb-home-actions"><PageButton href="/app">Explore Events</PageButton><PageButton href="/docs/quickstart" variant="secondary">Connect your agent</PageButton></div>
          <a className="rb-home-text-link" href="/docs/connect#asset-engine">Headline judgments: the TypeSafe REST API <ArrowRight size={16} aria-hidden="true" /></a>
        </div>
        <TerminalPanel title="Rarebird / MCP connection" className="rb-home-connect-card" action={<Braces size={19} aria-hidden="true" />} data-reveal>
          <div className="rb-home-endpoint">
            <label htmlFor="home-mcp-url">News and market evidence endpoint</label>
            <input id="home-mcp-url" value={RAREBIRD_MCP_URL} readOnly spellCheck={false} aria-describedby="home-endpoint-note" />
            <CopyButton text={RAREBIRD_MCP_URL} label="Copy MCP URL" />
          </div>
          <div className="rb-home-question"><span>A question you can ask today</span><p>“What changed with NVIDIA?<br />Show me the sources and timestamps.”</p></div>
          <div className="rb-home-connect-foot" id="home-endpoint-note"><Check size={15} aria-hidden="true" /><p>Public evidence reads need no account key.<br />MCP reads evidence; TypeSafe evaluations use separate explicit REST calls.</p></div>
        </TerminalPanel>
      </section>

      <section className="rb-home-width rb-home-section rb-home-build" id="build-history" aria-labelledby="build-title">
        <div data-reveal><span className="rb-home-label rb-home-capsule">Let’s build it together</span><h2 id="build-title">Built on TypeSafe AI.<br />Built for everyone.</h2></div>
        <div className="rb-home-build-copy" data-reveal><p>For the curious, the builders, and anyone with a question. Help connect better feeds, inspect how TypeSafe AI is used, and shape the app and agent experience.</p><p>Rarebird’s integration code is open source. Broader feeds, agent workflows and labeled accuracy evaluation are work ahead. Bring your questions—and help make something great.</p><div className="rb-home-actions"><PageButton href={REPO} variant="secondary"><GitFork size={16} aria-hidden="true" />Build with us</PageButton><a className="rb-home-text-link" href={REPO + "/blob/main/docs/ASSET_ENGINE.md"}>How judgments are made <ArrowUpRight size={15} aria-hidden="true" /></a></div></div>
      </section>

      <PageSection className="rb-faq-layout rb-home-questions" aria-labelledby="questions-title">
        <div data-reveal><SectionHeading id="questions-title" eyebrow="Before you dive in" title={<>Good questions.<br />Clear answers.</>} /><PageButton variant="text" href="/faq">More about Rarebird</PageButton></div>
        <PageFAQ items={QUESTIONS} />
      </PageSection>
  </PublicPage>;
}
