import { pageMetadata, SITE_TITLE, SITE_DESCRIPTION } from "@/lib/seo";
import { redirect } from "next/navigation";
import { legacyMarketDestination } from "@/lib/legacy-market-link";
import deploymentMode from "../../../../deployment-mode.json";
import { ArrowRight, ArrowUpRight, Braces, ChartNoAxesCombined, Check, Cpu, Fingerprint, GitFork, Newspaper, ShieldCheck } from "lucide-react";
import { PublicPage, PageHero, PageButton, PageSection, SectionHeading, CardTray, FeatureCard, TerminalPanel, PageFAQ } from "@/components/site/public-page";
import HomeAttentionPreview from "@/components/site/home-attention-preview";
import HomeWorkflow from "@/components/site/home-workflow";
import LandingNarrative from "@/components/site/enterprise-landing/landing-narrative";
import SiteFooter from "@/components/site/site-footer";
import CopyButton from "@/components/site/copy-button";
import { RAREBIRD_MCP_URL } from "@/components/site/connection-details";
import "./rarebird-home.css";

const REPO = "https://github.com/thepeternemec/rarebird";
export const metadata = pageMetadata("/", SITE_TITLE, SITE_DESCRIPTION);

const FEATURES = [
  { icon: ChartNoAxesCombined, title: "Notice what stands out", description: "Find unusual measured activity and developments worth a closer look. A move can deserve attention even when no matching news is found.", href: "/app/stocks", action: "Explore market attention" },
  { icon: Newspaper, title: "See what supports it", description: "Read the original reporting alongside market observations. Exact asset identities, source links and timestamps stay attached.", href: "/docs/data", action: "See the evidence" },
  { icon: Fingerprint, title: "Know when to recheck", description: "Every finding explains why it matters now, what would change the assessment and when it expires. Missing evidence stays explicit.", href: "/app/crypto", action: "Explore crypto attention" },
  { icon: Braces, title: "Share it with your agent", description: "Five capabilities through MCP and REST: search, attention, asset overview, feed and research. Structured evidence and Jev provenance stay attached.", href: "/docs/quickstart", action: "Connect your agent" },
];

const QUESTIONS = [
  { question: "What does Rarebird do?", answer: "Rarebird helps people and agents decide which stocks and crypto deserve a closer look. It brings measured market activity and relevant reporting into one asset-level Jev assessment, then publishes a ranked finding with evidence, uncertainty and expiry." },
  { question: "What can I use today?", answer: deploymentMode.landingOnly ? "The Rarebird app, API and MCP are coming early 2027. You can explore the project and documentation here, and follow our updates for the launch." : <>Explore the live <a href="/app/stocks">stock</a> and <a href="/app/crypto">crypto attention feeds</a>. Open a finding to inspect its evidence, assessment and expiry. Your agent can read the same saved assessments through <a href="/docs/quickstart">MCP</a> or REST. Coverage is bounded and may be partial.</> },
  { question: "Does a price move need a matching headline?", answer: "No. Unusual measured activity can remain on watch without a supported news explanation. Rarebird also separates news-supported moves, important reporting without a clear measured response, and conflicting evidence. A nearby headline does not prove what caused a move." },
  { question: "What does an attention score mean?", answer: "It is a heuristic investigation priority based on Jev’s combined assessment—not a probability that a price will rise, a confidence percentage or a forecast of returns. Read the evidence, coverage and expiry alongside the score." },
  { question: "How complete is the coverage?", answer: <>News coverage spans a 2,116-topic catalog; measured market coverage varies by asset, provider and available history. Broad crypto uses a disclosed movement screen, not the historical anomaly baseline available in the pilot. Missing or partial coverage never means nothing happened. <a href="/docs/data">See coverage and limitations.</a></> },
  { question: "What does type-safe AI mean here?", answer: "Structured schemas and runtime validation define what an agent can send and receive. TypeSafe AI’s Jev supplies bounded semantic judgments; Rarebird preserves the evidence and model provenance. Valid structure does not make a model’s judgment automatically correct. Public reads and questions do not invoke another model." },
  { question: "Does Rarebird trade or send alerts for me?", answer: "No. Opening the app or connecting an agent does not place trades or start notifications. Findings are reasons to investigate, not trading instructions or guarantees of profit." },
];

export default async function Home({ searchParams }: { searchParams: Promise<{ beat?: string; market?: string }> }) {
  const { beat, market } = await searchParams;
  if (typeof beat === "string" || typeof market === "string") redirect(legacyMarketDestination(beat, market));

  return <PublicPage active="/" className="rb-home rb-landing" skipTo="home-title"
    footer={<SiteFooter landing compact description="Market attention, backed by evidence. For people and agents." />}>
      <PageHero id="home-title" className="rb-home-hero" eyebrow="Stocks + crypto for people and agents"
        title={<>TypeSafe AI for markets.<br />Know what deserves attention.</>}
        description="Find stock and crypto developments worth investigating. Jev connects unusual market activity with relevant news, source evidence, uncertainty and clear expiry."
        actions={<><PageButton href="/app/stocks">Explore market attention</PageButton><PageButton href="/docs/quickstart" variant="secondary">Connect your agent</PageButton></>}
        note={<span>{deploymentMode.landingOnly ? "App, API and MCP — coming early 2027." : "Source-linked evidence. Clear expiry. No price forecasts."}</span>} />

      {!deploymentMode.landingOnly && <HomeAttentionPreview />}

      <section className="rb-home-foundation rb-home-width" aria-labelledby="home-process-title">
        <p id="home-process-title">From market activity to a reason to look closer.</p>
        <ol className="rb-home-foundation-grid">
          <li data-reveal="up"><ChartNoAxesCombined size={27} strokeWidth={1.5} aria-hidden="true" /><span>Observe activity<small>Moves · Volume · Market context</small></span></li>
          <li data-reveal="up" data-reveal-delay="1"><Newspaper size={27} strokeWidth={1.5} aria-hidden="true" /><span>Connect reporting<small>Relevant sources, not repeated headlines</small></span></li>
          <li data-reveal="up" data-reveal-delay="2"><Cpu size={27} strokeWidth={1.5} aria-hidden="true" /><span>Assess together<small>Jev judges the combined evidence</small></span></li>
          <li data-reveal="up" data-reveal-delay="3"><Braces size={27} strokeWidth={1.5} aria-hidden="true" /><span>Publish attention<small>Ranked · Structured · Expiring</small></span></li>
        </ol>
      </section>

      <section className="rb-home-width rb-home-section rb-home-engine" id="how-attention-works" aria-labelledby="attention-process-title">
        <div className="rb-home-platform-grid">
          <div className="rb-home-platform-copy" data-reveal>
            <span className="rb-home-label rb-home-capsule">How it works</span>
            <div className="rb-home-platform-heading"><h2 id="attention-process-title">TypeSafe AI.<br />Market and news, together.</h2></div>
            <div className="rb-home-platform-description">
              <p>Jev assesses market observations and relevant reporting together. The result explains what changed, why it deserves attention now, and what would change that view. Missing news never hides unusual measured activity.</p>
              <a className="rb-home-text-link" href="/app/stocks">See the findings <ArrowUpRight size={16} aria-hidden="true" /></a>
            </div>
          </div>
          <HomeWorkflow />
        </div>
        <div className="rb-home-engine-note"><ShieldCheck size={17} aria-hidden="true" /><p>A reason to investigate, not a forecast. Attention scores are heuristic priorities, not probabilities of profit. Coverage and original observation times stay visible.</p></div>
        <CardTray columns={4} className="rb-home-feature-tray" aria-label="Attention, evidence, validity and agent integration" data-reveal="scale">
          {FEATURES.map((feature, index) => <FeatureCard key={feature.title} className="rb-home-feature-cell" eyebrow={`0${index + 1}`}
            icon={<feature.icon size={42} strokeWidth={1.25} aria-hidden="true" />} title={feature.title} description={feature.description} href={feature.href} action={feature.action} />)}
        </CardTray>
      </section>

      <section className="rb-home-width rb-home-problem" aria-labelledby="evidence-title">
        <header className="rb-home-section-heading" data-reveal>
          <span className="rb-home-label rb-home-capsule">Look past the headline</span>
          <h2 id="evidence-title">Know what supports it.<br />Know what could change.</h2>
          <p>A useful finding is more than a score. Follow the sources, check the observations, and see where the evidence is missing or disagrees.</p>
        </header>
        <LandingNarrative />
      </section>

      <section className="rb-home-width rb-home-section rb-home-connect" id="connect-agent" aria-labelledby="connect-title">
        <div className="rb-home-connect-copy" data-reveal>
          <span className="rb-home-label rb-home-capsule">The same findings for your agent</span>
          <h2 id="connect-title">Your agent.<br />The same evidence.</h2>
          <p>Five capabilities through MCP and REST: search, attention, asset overview, feed and research. Open one asset to read price, useful news and saved attention together. Original evidence, uncertainty and expiry stay attached. Reads do not run a new model.</p>
          <div className="rb-home-actions"><PageButton href="/docs/quickstart">Connect your agent</PageButton><PageButton href="/docs/connect" variant="secondary">Explore the API</PageButton></div>
          <a className="rb-home-text-link" href="/app/stocks">Prefer to look around first? Open the app <ArrowRight size={16} aria-hidden="true" /></a>
        </div>
        <TerminalPanel title="Rarebird / MCP connection" className="rb-home-connect-card" action={<Braces size={19} aria-hidden="true" />} data-reveal>
          {deploymentMode.landingOnly ? <><div className="rb-home-question"><span>App · API · MCP</span><p>{deploymentMode.launchMessage}</p></div><div className="rb-home-connect-foot"><p>We’re building the next version of Rarebird.<br /><a href="/paused">Follow the launch</a></p></div></> : <>
          <div className="rb-home-endpoint">
            <label htmlFor="home-mcp-url">Market attention for your agent</label>
            <input id="home-mcp-url" value={RAREBIRD_MCP_URL} readOnly spellCheck={false} aria-describedby="home-endpoint-note" />
            <CopyButton text={RAREBIRD_MCP_URL} label="Copy MCP URL" />
          </div>
          <div className="rb-home-question"><span>Ask your connected agent</span><p>“What newly deserves attention?<br />Show me why, and what would change it.”</p></div>
          <div className="rb-home-connect-foot" id="home-endpoint-note"><Check size={15} aria-hidden="true" /><p>Public evidence reads need no account key.<br />Connecting does not enable trading or notifications.</p></div>
          </>}
        </TerminalPanel>
      </section>

      <section className="rb-home-width rb-home-section rb-home-build" id="build-history" aria-labelledby="build-title">
        <div data-reveal><span className="rb-home-label rb-home-capsule">Building in public</span><h2 id="build-title">Clear evidence.<br />An open foundation.</h2></div>
        <div className="rb-home-build-copy" data-reveal><p>Help improve the observations, evaluate the judgments, and make coverage gaps easier to understand. Rarebird’s integration code is open source under the MIT license.</p><p>Wider measured coverage and better calibration remain work ahead. The aim is a dependable investigation tool for people and agents—not another opaque prediction.</p><div className="rb-home-actions"><PageButton href={REPO} variant="secondary"><GitFork size={16} aria-hidden="true" />Build with us</PageButton><a className="rb-home-text-link" href={REPO + "/blob/main/README.md"}>Explore the project <ArrowUpRight size={15} aria-hidden="true" /></a></div></div>
      </section>

      <PageSection className="rb-faq-layout rb-home-questions" aria-labelledby="questions-title">
        <div data-reveal><SectionHeading id="questions-title" eyebrow="Coverage and clarity" title={<>What to expect.<br />What not to assume.</>} /><PageButton variant="text" href="/docs">Read the documentation</PageButton></div>
        <PageFAQ items={QUESTIONS} />
      </PageSection>
  </PublicPage>;
}
