import { pageMetadata, SITE_TITLE, SITE_DESCRIPTION } from "@/lib/seo";
import { ArrowRight, ArrowUpRight, Braces, Check, GitFork, ShieldCheck } from "lucide-react";
import { PublicPage, PageHero, PageButton, PageSection, SectionHeading, TerminalPanel, PageFAQ } from "@/components/site/public-page";
import HomeWorkflow from "@/components/site/home-workflow";
import SiteFooter from "@/components/site/site-footer";
import CopyButton from "@/components/site/copy-button";
import { RAREBIRD_MCP_URL } from "@/components/site/connection-details";
import "./rarebird-home.css";

const REPO = "https://github.com/thepeternemec/rarebird";
export const metadata = pageMetadata("/", SITE_TITLE, SITE_DESCRIPTION);
const QUESTIONS = [
  { question: "What is Rarebird?", answer: "An agent built for prediction markets on Jev by TypeSafe AI. Its purpose is autonomous research infrastructure: form a question, gather evidence, price the probability and validate the result live." },
  { question: "Why prediction markets?", answer: "They are a rare test with a resolution rule. A market states a price, an event settles it, and the outcome can be checked out of sample. That makes them a scoreboard for machine reasoning, not a stage for confident prose." },
  { question: "What is Jev?", answer: "Jev is TypeSafe AI’s judgment layer. It reads supplied evidence and produces structured, typed assessments instead of free text: identity, relevance, novelty, materiality and probability. Those judgments are ranked and auditable; they are not verified facts on their own." },
  { question: "What counts as empirical edge?", answer: "A measurable, repeatable improvement over the market’s own price, measured out of sample and after costs. A single good call is noise. We report calibration and prompt resolution criteria, not a highlight reel." },
  { question: "Is this trading real money today?", answer: "Not yet. Rarebird is paused while we rebuild around prediction markets. Nothing here is financial advice, and we do not present forecasts as results or claim returns that have not been settled." },
];
const LOOP = [
  { step: "Form a question", detail: "Resolution rule · Deadline · Outcome set" },
  { step: "Research autonomously", detail: "Sources · Base rates · Contradictions" },
  { step: "Price the edge", detail: "Jev judgments · Market price · Uncertainty" },
  { step: "Validate live", detail: "Settled outcomes · Calibration · Real stakes" },
];

export default function Home() {
  return <PublicPage active="/" className="rb-home rb-landing" skipTo="home-title"
    footer={<SiteFooter landing compact description="Autonomous research for prediction markets." />}>
    <PageHero id="home-title" className="rb-home-hero" eyebrow="Prediction markets · Jev by TypeSafe AI"
      title={<>Predict the future.<br /><span>Prove it with real stakes.</span></>}
      description="Rarebird is an agent built for prediction markets on Jev by TypeSafe AI. It builds autonomous research infrastructure: form a hypothesis, gather the evidence, price the edge, then validate the call live."
      actions={<><PageButton href="/docs">Read the thesis</PageButton><PageButton href="/docs/connect" variant="secondary">Connect an agent</PageButton></>}
      note={<span className="rb-home-live-note"><span aria-hidden="true" />Machine intelligence, judged out of sample</span>} />

    <section className="rb-home-foundation rb-home-width" aria-labelledby="home-process-title">
      <p id="home-process-title">A research loop with a scoreboard attached.</p>
      <ol className="rb-home-foundation-grid">
        {LOOP.map((item, index) => <li key={item.step} data-reveal="up" data-reveal-delay={index}>
          <span>{item.step}<small>{item.detail}</small></span>
        </li>)}
      </ol>
    </section>

    <section className="rb-home-width rb-home-section rb-home-engine" id="how-attention-works" aria-labelledby="attention-process-title">
      <div className="rb-home-platform-grid">
        <div className="rb-home-platform-copy" data-reveal>
          <span className="rb-home-label rb-home-capsule">Why prediction markets</span>
          <div className="rb-home-platform-heading"><h2 id="attention-process-title">Static exams lie.<br />Live markets settle.</h2></div>
          <div className="rb-home-platform-description"><p>We believe machine intelligence should not be judged on static exams, but on whether it can predict out-of-sample events with real-world stakes. A market gives us a price, a deadline and a result — so an agent’s reasoning can be checked instead of admired.</p><a className="rb-home-text-link" href="/docs">How the research works <ArrowUpRight size={16} aria-hidden="true" /></a></div>
        </div>
        <HomeWorkflow />
      </div>
      <div className="rb-home-engine-note"><ShieldCheck size={17} aria-hidden="true" /><p>Every claim keeps its sources, timestamps, uncertainty and resolution criteria. A forecast is only as good as the outcome that settles it.</p></div>
    </section>

    <section className="rb-home-width rb-home-section rb-home-connect" id="connect-agent" aria-labelledby="connect-title">
      <div className="rb-home-connect-copy" data-reveal>
        <span className="rb-home-label rb-home-capsule">The research loop</span>
        <h2 id="connect-title">Autonomous research.<br />Accountable results.</h2>
        <p>Rarebird connects evidence, Jev judgments and market prices over MCP and REST, so an agent can research a question end to end and be scored on what it actually got right.</p>
        <div className="rb-home-actions"><PageButton href="/docs/quickstart">Connect your agent</PageButton><PageButton href="/docs/connect" variant="secondary">Explore the API</PageButton></div>
      </div>
      <TerminalPanel title="Rarebird / MCP connection" className="rb-home-connect-card" action={<Braces size={19} aria-hidden="true" />} data-reveal>
        <div className="rb-home-endpoint"><label htmlFor="home-mcp-url">Add Rarebird to your agent</label><input id="home-mcp-url" value={RAREBIRD_MCP_URL} readOnly spellCheck={false} aria-describedby="home-endpoint-note" /><CopyButton text={RAREBIRD_MCP_URL} label="Copy MCP URL" /></div>
        <div className="rb-home-question"><span>Ask your connected agent</span><p>“What is mispriced about the next central-bank decision? Show the evidence and the resolution rule.”</p></div>
        <div className="rb-home-connect-foot" id="home-endpoint-note"><Check size={15} aria-hidden="true" /><p>Public reads need no account key.<br />Reading a finding does not start a new model call.</p></div>
      </TerminalPanel>
    </section>

    <section className="rb-home-width rb-home-section rb-home-build" id="build-history" aria-labelledby="build-title">
      <div data-reveal><span className="rb-home-label rb-home-capsule">Building in public</span><h2 id="build-title">Open research.<br />Open scoreboard.</h2></div>
      <div className="rb-home-build-copy" data-reveal><p>Follow the questions, the builds and the misses. Rarebird’s integration code is open source under the MIT license, and settled outcomes will be reported whether or not they flatter us.</p><div className="rb-home-actions"><PageButton href={REPO} variant="secondary"><GitFork size={16} aria-hidden="true" />Build with us</PageButton><a className="rb-home-text-link" href="/docs/data">Explore the data <ArrowRight size={15} aria-hidden="true" /></a></div></div>
    </section>

    <PageSection className="rb-faq-layout rb-home-questions" aria-labelledby="questions-title"><div data-reveal><SectionHeading id="questions-title" eyebrow="A little more context" title={<>A few good<br /><span>questions.</span></>} /><PageButton variant="text" href="/docs">Read the documentation</PageButton></div><PageFAQ items={QUESTIONS} /></PageSection>
  </PublicPage>;
}
