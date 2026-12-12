import { pageMetadata, SITE_TITLE, SITE_DESCRIPTION } from "@/lib/seo";
import { ArrowRight, ArrowUpRight, Braces, ChartNoAxesCombined, Check, Cpu, GitFork, Newspaper, ShieldCheck } from "lucide-react";
import { PublicPage, PageHero, PageButton, PageSection, SectionHeading, TerminalPanel, PageFAQ } from "@/components/site/public-page";
import HomeAttentionPreview from "@/components/site/home-attention-preview";
import HomeWorkflow from "@/components/site/home-workflow";
import SiteFooter from "@/components/site/site-footer";
import CopyButton from "@/components/site/copy-button";
import { RAREBIRD_MCP_URL } from "@/components/site/connection-details";
import "./rarebird-home.css";

const REPO = "https://github.com/thepeternemec/rarebird";
export const metadata = pageMetadata("/", SITE_TITLE, SITE_DESCRIPTION);
const QUESTIONS = [
  { question: "What should I use Rarebird for?", answer: "Discover stock and crypto developments worth investigating. Rarebird brings measured price activity and relevant reporting together, then explains what changed, why it deserves attention and what would change the assessment." },
  { question: "How often does the feed update?", answer: "Collection runs every ten minutes. News stays in a rolling twelve-hour window. Each price and finding keeps its original timestamp, coverage and expiry, so a delayed source is visible. Coverage is partial and a quiet feed does not prove nothing happened." },
  { question: "Can news appear before a price move?", answer: "Yes. Novel, material reporting can appear in News discoveries without a measured price move. That is a reason to investigate; it does not establish that the news is unpriced or that a price will move next." },
  { question: "What do the scores mean?", answer: "TypeSafe AI’s Jev assesses exact asset identity, relevance, novelty and materiality. The attention score prioritizes investigation. These are semantic judgments, not verified facts or probabilities of profit; valid structure does not make a model’s judgment automatically correct." },
  { question: "Do I need an account or API key?", answer: "No. The app and public MCP/API reads are available without signing in during early access. Open one stock or coin to inspect its price, reporting and evidence together. Your connected agent reads the same saved findings." },
];

export default function Home() {
  return <PublicPage active="/" className="rb-home rb-landing" skipTo="home-title"
    footer={<SiteFooter landing compact description="Market intelligence with a reason to look closer." />}>
    <PageHero id="home-title" className="rb-home-hero" eyebrow="Live early access · People + agents"
      title={<>Find what matters.<br /><span>In stocks and crypto.</span></>}
      description="Price moves and fresh reporting, checked together by TypeSafe AI. Understand what changed, why it deserves attention, and where the evidence is missing."
      actions={<><PageButton href="/app/stocks">Explore stocks</PageButton><PageButton href="/app/crypto" variant="secondary">Explore crypto</PageButton></>}
      note={<span className="rb-home-live-note"><span aria-hidden="true" />Updated every 10 minutes · Free early access</span>} />

    <HomeAttentionPreview />

    <section className="rb-home-foundation rb-home-width" aria-labelledby="home-process-title">
      <p id="home-process-title">From the feed to a reason to look closer.</p>
      <ol className="rb-home-foundation-grid">
        <li data-reveal="up"><ChartNoAxesCombined size={25} strokeWidth={1.5} aria-hidden="true" /><span>Observe the market<small>Prices · Measured moves · Context</small></span></li>
        <li data-reveal="up" data-reveal-delay="1"><Newspaper size={25} strokeWidth={1.5} aria-hidden="true" /><span>Find useful reporting<small>Exact assets · Original sources</small></span></li>
        <li data-reveal="up" data-reveal-delay="2"><Cpu size={25} strokeWidth={1.5} aria-hidden="true" /><span>Assess together<small>Jev checks the combined evidence</small></span></li>
        <li data-reveal="up" data-reveal-delay="3"><Braces size={25} strokeWidth={1.5} aria-hidden="true" /><span>Make it usable<small>Clear explanations · Typed outputs</small></span></li>
      </ol>
    </section>

    <section className="rb-home-width rb-home-section rb-home-engine" id="how-attention-works" aria-labelledby="attention-process-title">
      <div className="rb-home-platform-grid">
        <div className="rb-home-platform-copy" data-reveal>
          <span className="rb-home-label rb-home-capsule">The context behind the finding</span>
          <div className="rb-home-platform-heading"><h2 id="attention-process-title">Market and news.<br />A clearer picture.</h2></div>
          <div className="rb-home-platform-description"><p>Open one stock or coin. Its price, useful reporting, Jev judgments and source metadata belong in the same window. Every finding explains why it matters now and what would change that view.</p><a className="rb-home-text-link" href="/app/stocks">Open the workspace <ArrowUpRight size={16} aria-hidden="true" /></a></div>
        </div>
        <HomeWorkflow />
      </div>
      <div className="rb-home-engine-note"><ShieldCheck size={17} aria-hidden="true" /><p>Attention is a reason to investigate. Original sources, timestamps, uncertainty and expiry stay attached.</p></div>
    </section>

    <section className="rb-home-width rb-home-section rb-home-connect" id="connect-agent" aria-labelledby="connect-title">
      <div className="rb-home-connect-copy" data-reveal>
        <span className="rb-home-label rb-home-capsule">For your agent, too</span>
        <h2 id="connect-title">One shared view.<br />Your own workflow.</h2>
        <p>Five capabilities over MCP and REST: search, attention, asset overview, feed and research. Your agent gets the same saved findings, with a clear answer and supporting evidence when you ask for it.</p>
        <div className="rb-home-actions"><PageButton href="/docs/quickstart">Connect your agent</PageButton><PageButton href="/docs/connect" variant="secondary">Explore the API</PageButton></div>
      </div>
      <TerminalPanel title="Rarebird / MCP connection" className="rb-home-connect-card" action={<Braces size={19} aria-hidden="true" />} data-reveal>
        <div className="rb-home-endpoint"><label htmlFor="home-mcp-url">Add Rarebird to your agent</label><input id="home-mcp-url" value={RAREBIRD_MCP_URL} readOnly spellCheck={false} aria-describedby="home-endpoint-note" /><CopyButton text={RAREBIRD_MCP_URL} label="Copy MCP URL" /></div>
        <div className="rb-home-question"><span>Ask your connected agent</span><p>“What deserves attention in crypto right now? Explain why.”</p></div>
        <div className="rb-home-connect-foot" id="home-endpoint-note"><Check size={15} aria-hidden="true" /><p>Public reads need no account key.<br />Reading a finding does not start a new model call.</p></div>
      </TerminalPanel>
    </section>

    <section className="rb-home-width rb-home-section rb-home-build" id="build-history" aria-labelledby="build-title">
      <div data-reveal><span className="rb-home-label rb-home-capsule">Building in public</span><h2 id="build-title">Open source.<br />Open to better questions.</h2></div>
      <div className="rb-home-build-copy" data-reveal><p>Help improve identity matching, evidence quality and the questions we ask of the feed. Rarebird’s integration code is open source under the MIT license.</p><div className="rb-home-actions"><PageButton href={REPO} variant="secondary"><GitFork size={16} aria-hidden="true" />Build with us</PageButton><a className="rb-home-text-link" href="/docs/data">Explore the coverage <ArrowRight size={15} aria-hidden="true" /></a></div></div>
    </section>

    <PageSection className="rb-faq-layout rb-home-questions" aria-labelledby="questions-title"><div data-reveal><SectionHeading id="questions-title" eyebrow="A little more context" title={<>A few good<br /><span>questions.</span></>} /><PageButton variant="text" href="/docs">Read the documentation</PageButton></div><PageFAQ items={QUESTIONS} /></PageSection>
  </PublicPage>;
}
