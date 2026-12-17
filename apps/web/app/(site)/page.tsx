import { pageMetadata, SITE_TITLE, SITE_DESCRIPTION } from "@/lib/seo";
import { ArrowRight, ArrowUpRight, Braces, ChartNoAxesCombined, Check, Cpu, GitFork, Newspaper, ShieldCheck } from "lucide-react";
import { PublicPage, PageHero, PageButton, PageSection, SectionHeading, TerminalPanel, PageFAQ } from "@/components/site/public-page";
import HomeWorkflow from "@/components/site/home-workflow";
import SiteFooter from "@/components/site/site-footer";
import CopyButton from "@/components/site/copy-button";
import { RAREBIRD_MCP_URL } from "@/components/site/connection-details";
import "./rarebird-home.css";

const REPO = "https://github.com/thepeternemec/rarebird";
export const metadata = pageMetadata("/", SITE_TITLE, SITE_DESCRIPTION);
const QUESTIONS = [
  { question: "What does Rarebird run on?", answer: "TypeSafe AI technology. Jev reads supplied evidence and returns structured, typed judgments — identity, relevance, novelty and materiality — instead of free text. The research layer around it is what we build." },
  { question: "What is the moat, then?", answer: "Not the model — everyone can call a frontier model. The moat is infrastructure: crawler coverage and speed, especially non-English and local sources; deduplication and source-credibility scoring; linking an event to the exact Polymarket question and its resolution rules; timestamped probability changes with calibration over time; and knowing when a market has not reacted yet." },
  { question: "Where do you start?", answer: "Slow, news-driven markets: geopolitics, AI and tech announcements, company events, culture and regional politics. We skip Fed decisions, major elections and live sports at first — those are dominated by market makers and execution bots, where profitable bots win through timing and entry price, not superior forecasting." },
  { question: "How do you measure success?", answer: "For 30 days we paper-trade only. Each signal records the market price before it fires, then at 5 minutes, 1 hour and 24 hours, with a probability range, confidence, source links and the resolution rule. We measure profit after spread, fees and realistic slippage — not prediction accuracy. If we can't beat the market price after costs across roughly 100 signals, we kill it." },
  { question: "Do I need an account or API key?", answer: "No. The app and public MCP/API reads are available without signing in during early access. Reading a finding does not start a model call, and nothing here is live trading advice." },
];

export default function Home() {
  return <PublicPage active="/" className="rb-home rb-landing" skipTo="home-title" strip={false}
    footer={<SiteFooter landing compact description="Research infrastructure for prediction markets." />}>
    <PageHero id="home-title" className="rb-home-hero" eyebrow="TypeSafe AI · Prediction markets"
      title={<>Price the news.<br /><span>Before the market reacts.</span></>}
      description="Rarebird runs on TypeSafe AI technology. We build the research infrastructure to catch a development, map it to its market and its resolution rules, and price it — then measure whether we beat the market, after costs."
      actions={<><PageButton href="/docs">Read the thesis</PageButton><PageButton href="/app/stocks" variant="secondary">Open the workspace</PageButton></>}
      note={<span className="rb-home-live-note"><span aria-hidden="true" />Paper-trading prediction markets · Free early access</span>} />


    <section className="rb-home-foundation rb-home-width" aria-labelledby="home-process-title">
      <p id="home-process-title">The moat isn't the model. It's the pipeline.</p>
      <ol className="rb-home-foundation-grid">
        <li data-reveal="up"><Newspaper size={25} strokeWidth={1.5} aria-hidden="true" /><span>Ingest everywhere<small>Crawlers · Speed · Local sources</small></span></li>
        <li data-reveal="up" data-reveal-delay="1"><ShieldCheck size={25} strokeWidth={1.5} aria-hidden="true" /><span>Trust the source<small>Dedup · Credibility scoring</small></span></li>
        <li data-reveal="up" data-reveal-delay="2"><Cpu size={25} strokeWidth={1.5} aria-hidden="true" /><span>Map to the market<small>Event → question · Resolution rules</small></span></li>
        <li data-reveal="up" data-reveal-delay="3"><ChartNoAxesCombined size={25} strokeWidth={1.5} aria-hidden="true" /><span>Price over time<small>Timestamped moves · Calibration</small></span></li>
      </ol>
    </section>

    <section className="rb-home-width rb-home-section rb-home-engine" id="how-attention-works" aria-labelledby="attention-process-title">
      <div className="rb-home-platform-grid">
        <div className="rb-home-platform-copy" data-reveal>
          <span className="rb-home-label rb-home-capsule">The infrastructure moat</span>
          <div className="rb-home-platform-heading"><h2 id="attention-process-title">Frontier models aren't the edge.<br />Coverage and timing are.</h2></div>
          <div className="rb-home-platform-description"><p>Everyone can call a frontier model. Rarebird builds the hard parts: fast, multilingual crawlers; deduplication and source credibility; mapping an event to the exact Polymarket question and its resolution rules; timestamped probability moves with calibration over time — and knowing when a market hasn't reacted yet.</p><a className="rb-home-text-link" href="/docs">How the research works <ArrowUpRight size={16} aria-hidden="true" /></a></div>
        </div>
        <HomeWorkflow />
      </div>
      <div className="rb-home-engine-note"><ShieldCheck size={17} aria-hidden="true" /><p>We skip Fed decisions, major elections and live sports at first. We start where timing and entry price still win: geopolitics, AI and tech, company events, culture and regional politics.</p></div>
    </section>

    <section className="rb-home-width rb-home-section rb-home-connect" id="connect-agent" aria-labelledby="connect-title">
      <div className="rb-home-connect-copy" data-reveal>
        <span className="rb-home-label rb-home-capsule">How we measure</span>
        <h2 id="connect-title">Paper-trade first.<br />Beat the price, after costs.</h2>
        <p>For 30 days we paper-trade only: map each event to its markets, record the price before our signal, then at 5 minutes, 1 hour and 24 hours. We output a probability range, confidence, source links and the resolution rule — then measure profit after spread, fees and realistic slippage.</p>
        <div className="rb-home-actions"><PageButton href="/docs/quickstart">Connect your agent</PageButton><PageButton href="/docs/connect" variant="secondary">Explore the API</PageButton></div>
      </div>
      <TerminalPanel title="Rarebird / MCP connection" className="rb-home-connect-card" action={<Braces size={19} aria-hidden="true" />} data-reveal>
        <div className="rb-home-endpoint"><label htmlFor="home-mcp-url">Add Rarebird to your agent</label><input id="home-mcp-url" value={RAREBIRD_MCP_URL} readOnly spellCheck={false} aria-describedby="home-endpoint-note" /><CopyButton text={RAREBIRD_MCP_URL} label="Copy MCP URL" /></div>
        <div className="rb-home-question"><span>Ask your connected agent</span><p>“What just moved, what is the relevant market, and has it priced this yet?”</p></div>
        <div className="rb-home-connect-foot" id="home-endpoint-note"><Check size={15} aria-hidden="true" /><p>Public reads need no account key.<br />Reading a finding does not start a new model call.</p></div>
      </TerminalPanel>
    </section>

    <section className="rb-home-width rb-home-section rb-home-build" id="build-history" aria-labelledby="build-title">
      <div data-reveal><span className="rb-home-label rb-home-capsule">The bar</span><h2 id="build-title">Kill it if it can't<br />beat the market.</h2></div>
      <div className="rb-home-build-copy" data-reveal><p>If we can't beat the market price after costs across roughly 100 signals, we stop. That discipline is the product. Rarebird's integration code is open source under the MIT license.</p><div className="rb-home-actions"><PageButton href={REPO} variant="secondary"><GitFork size={16} aria-hidden="true" />Build with us</PageButton><a className="rb-home-text-link" href="/docs/data">Explore the coverage <ArrowRight size={15} aria-hidden="true" /></a></div></div>
    </section>

    <PageSection className="rb-faq-layout rb-home-questions" aria-labelledby="questions-title"><div data-reveal><SectionHeading id="questions-title" eyebrow="A little more context" title={<>A few good<br /><span>questions.</span></>} /><PageButton variant="text" href="/docs">Read the documentation</PageButton></div><PageFAQ items={QUESTIONS} /></PageSection>
  </PublicPage>;
}
