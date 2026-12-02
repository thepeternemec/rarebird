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

const TITLE = "Rarebird — Real-world data. Built on TypeSafe AI.";
const DESCRIPTION = "Real-world feeds and AI agents, connected through TypeSafe headline identity and relevance judgments, with sources and review thresholds.";
const REPO = "https://github.com/thepeternemec/rarebird";

export const metadata = {
  title: TITLE, description: DESCRIPTION, alternates: { canonical: "/" },
  openGraph: { title: TITLE, description: DESCRIPTION, url: "/", siteName: "Rarebird", type: "website" },
  twitter: { card: "summary_large_image", title: TITLE, description: DESCRIPTION },
};

const FEATURES = [
  { icon: Newspaper, title: "Collect real-world feeds", description: "Read stock and crypto headlines with original links, publishers and timestamps. Feed membership is a retrieval hint, not proof of identity.", href: "/docs/data", action: "See coverage" },
  { icon: MessageSquare, title: "Resolve the asset", description: "Select an exact company or cryptocurrency. Jev checks whether each title refers to that identity, including ambiguous names and indirect references.", href: "/app/engine", action: "Inspect an asset" },
  { icon: Fingerprint, title: "Inspect the judgments", description: "See separate probabilities for asset identity and market relevance. Keep the original headline and model metadata attached.", href: "/docs/connect#asset-engine", action: "Explore the API" },
  { icon: Braces, title: "Control the workflow", description: "Set acceptance and review thresholds in code. Read feed evidence over MCP and request TypeSafe judgments explicitly through REST.", href: "/docs/quickstart", action: "Connect your agent" },
];

const QUESTIONS = [
  { question: "What are you building?", answer: "Rarebird is an interface between real-world data and AI agents. The first release connects stock and crypto headlines to exact asset identities, using TypeSafe AI for typed identity and relevance judgments." },
  { question: "What can I use today?", answer: <>Explore raw headlines in the <a href="/app/engine">TypeSafe asset engine</a>, inspect identity and relevance probabilities, adjust review thresholds, and export the judgments. Source-linked market workspaces and public MCP evidence reads remain available.</> },
  { question: "How does TypeSafe AI use the feeds?", answer: "An explicit evaluation sends a bounded page of raw collected titles and the selected catalog identity to Jev. Jev returns two probabilities per title: whether it refers to that asset, and whether it is relevant to that asset’s business, network or market context. The original source links stay attached." },
  { question: "What does the probability mean?", answer: "It is a title-level semantic judgment, not a future-price forecast or verification of the report. Rarebird’s acceptance thresholds have not been calibrated against labeled outcomes. Uncertain matches can be routed to review; no ticker assignment or action is written automatically." },
  { question: "Can my agent use Rarebird?", answer: <>Use MCP for source-linked news and market evidence. The <a href="/docs/connect#asset-engine">asset-engine REST API</a> provides explicit identity and relevance evaluations using the operator’s TypeSafe credits. GET reads never trigger a model call.</> },
  { question: "Can anyone build on Rarebird?", answer: <>Rarebird is open source under the MIT license. Inspect the <a href={REPO}>code</a>, improve feed coverage and help evaluate semantic matching. The old event-prediction and generative research models are retired.</> },
];

export default async function Home({ searchParams }: { searchParams: Promise<{ beat?: string; market?: string }> }) {
  const { beat, market } = await searchParams;
  if (typeof beat === "string" || typeof market === "string") redirect(legacyMarketDestination(beat, market));

  return <PublicPage active="/" className="rb-home rb-landing" skipTo="home-title"
    footer={<SiteFooter landing compact description="Real-world evidence. Typed judgments. Built on TypeSafe AI." />}>
      <PageHero id="home-title" className="rb-home-hero" eyebrow="Built on TypeSafe AI"
        title={<>Real-world data.<br />Decisions with evidence.</>}
        description="Connect real-world feeds to AI agents. Start with headline identity and relevance, typed probabilities, and review thresholds you control."
        actions={<><PageButton href="/app/engine">Explore the engine</PageButton><PageButton href="/docs/quickstart" variant="secondary">Connect your agent</PageButton></>}
        note={<span>Inspect headline identity and relevance in the app. Keep sources and uncertainty in view.</span>} />

      <section className="rb-home-foundation rb-home-width" aria-label="The Rarebird foundation">
        <p>Real-world inputs. TypeSafe AI. An open foundation for everyone.</p>
        <div className="rb-home-foundation-grid">
          <div data-reveal="up"><Newspaper size={27} strokeWidth={1.5} aria-hidden="true" data-float="slow" /><span>Real-world feeds<small>News + market observations</small></span></div>
          <div data-reveal="up" data-reveal-delay="1"><Cpu size={27} strokeWidth={1.5} aria-hidden="true" data-float="slow" /><span>TypeSafe AI<small>Typed asset judgments</small></span></div>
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
            <div className="rb-home-platform-heading"><h2 id="prediction-title">Your asset.<br />Typed judgments.<br />Sources attached.</h2></div>
            <div className="rb-home-platform-description">
              <p>Choose an exact asset. TypeSafe checks each raw title for identity and relevance. Your code decides which matches are accepted, reviewed or excluded.</p>
              <a className="rb-home-text-link" href="/app/engine">Open the asset engine <ArrowUpRight size={16} aria-hidden="true" /></a>
            </div>
          </div>
          <HomeWorkflow />
        </div>
        <div className="rb-home-engine-note"><ShieldCheck size={17} aria-hidden="true" /><p>The first engine judges headline identity and relevance. It does not predict prices or verify reporting. Evaluations use TypeSafe credits only after an explicit request; uncertain cases remain visible for review.</p></div>

        <CardTray columns={4} className="rb-home-feature-tray" aria-label="From real-world feeds to questions and probabilities" data-reveal="scale">
          {FEATURES.map((feature, index) => <FeatureCard key={feature.title} className="rb-home-feature-cell" eyebrow={`0${index + 1}`}
            icon={<feature.icon size={42} strokeWidth={1.25} aria-hidden="true" />} title={feature.title} description={feature.description} href={feature.href} action={feature.action} />)}
        </CardTray>
      </section>

      <section className="rb-home-width rb-home-section rb-home-connect" id="connect-agent" aria-labelledby="connect-title">
        <div className="rb-home-connect-copy" data-reveal>
          <span className="rb-home-label rb-home-capsule">Your question. Your way.</span>
          <h2 id="connect-title">In the app.<br />Or with your agent.</h2>
          <p>Read the same source-linked stock and crypto evidence in either workflow. Inspect semantic judgments in the asset engine or integrate explicit TypeSafe evaluations through REST.</p>
          <div className="rb-home-actions"><PageButton href="/app/engine">Explore the engine</PageButton><PageButton href="/docs/quickstart" variant="secondary">Connect your agent</PageButton></div>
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
