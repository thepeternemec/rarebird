import { redirect } from "next/navigation";
import { legacyMarketDestination } from "@/lib/legacy-market-link";
import { ArrowRight, ArrowUpRight, Braces, Check, ChevronDown, Clock3, Code2, Cpu, Fingerprint, GitFork, Globe, Newspaper, Radio, ShieldCheck, Sparkles } from "lucide-react";
import HomeNavigation from "@/components/site/home-navigation";
import HomeWorkflow from "@/components/site/home-workflow";
import SiteFooter from "@/components/site/site-footer";
import CopyButton from "@/components/site/copy-button";
import { BrandWordmark } from "@/components/site/brand-mark";
import { RAREBIRD_MCP_URL } from "@/components/site/connection-details";
import { EARLY_ACCESS_END } from "@/components/site/access-offer";
import "./rarebird-home.css";

const TITLE = "Rarebird — A prediction engine for markets";
const DESCRIPTION = "Market questions, source evidence and clear probabilities. Explore Rarebird's prediction engine built on TypeSafe AI, alongside stock and crypto news and market data.";
const REPO = "https://github.com/thepeternemec/rarebird";

export const metadata = {
  title: TITLE, description: DESCRIPTION, alternates: { canonical: "/" },
  openGraph: { title: TITLE, description: DESCRIPTION, url: "/", siteName: "Rarebird", type: "website" },
  twitter: { card: "summary_large_image", title: TITLE, description: DESCRIPTION },
};

const QUESTIONS = [
  { question: "What is Rarebird?", answer: "Rarebird is an open-source prediction engine for markets, built on TypeSafe AI. It brings together a Jev event-prediction backend and source-linked stock and crypto evidence. The first Jev integration evaluates fresh headlines; market-data inputs for Jev are planned." },
  { question: "Can I ask my own prediction question?", answer: <>The <a href="/docs/connect#jev-predictions">Jev REST API</a> accepts a binary future-event question, a time horizon and observable yes/no criteria. It requires operator TypeSafe configuration. The browser question interface and prediction cards are being built; you can explore the existing market workspace today.</> },
  { question: "What does the probability mean?", answer: "It is an experimental model estimate based on the supplied evidence. Future-event accuracy has not been validated for this feed. Missing or unrelated evidence produces no published estimate. Rarebird does not place trades." },
  { question: "Can my agent use Rarebird?", answer: <>Yes. Connect over MCP to read news and market evidence, or use REST. Jev prediction requests currently use REST only. Public evidence reads need no account key. <a href="/docs/quickstart">Connect your agent</a>.</> },
  { question: "Is Rarebird open source?", answer: <>Yes, under the MIT license. Explore the <a href={REPO}>source code</a>, inspect the question definitions and thresholds, or contribute. Populated feeds and live model requests require the relevant provider configuration.</> },
];

export default async function Home({ searchParams }: { searchParams: Promise<{ beat?: string; market?: string }> }) {
  const { beat, market } = await searchParams;
  if (typeof beat === "string" || typeof market === "string") redirect(legacyMarketDestination(beat, market));
  return <>
    <HomeNavigation />
    <main className="rb-home">
      <section className="rb-home-hero" aria-labelledby="home-title">
        <div className="rb-home-width">
          <div className="rb-home-hero-copy">
            <a className="rb-home-announcement" href="#prediction-engine"><span className="rb-home-status-dot" /> A prediction engine for markets <ArrowUpRight size={13} aria-hidden="true" /></a>
            <h1 id="home-title" tabIndex={-1}>Follow the evidence.<br /><span>Question what comes next.</span></h1>
            <p className="rb-home-lede">News. Market data. A clearer view of the possibilities.<br className="rb-home-desktop-break" /> Explore market predictions built on TypeSafe AI.</p>
            <div className="rb-home-actions"><a className="rb-home-button" href="#prediction-engine">Explore the engine <ArrowUpRight size={16} aria-hidden="true" /></a><a className="rb-home-button rb-home-button-secondary" href="/app/stocks">Open the markets <ArrowRight size={16} aria-hidden="true" /></a></div>
            <p className="rb-home-hero-note"><GitFork size={12} aria-hidden="true" /> Open source <span>·</span> Built on TypeSafe AI <span>·</span> Stocks + crypto</p>
          </div>
          <HomeWorkflow />
        </div>
      </section>

      <section className="rb-home-foundation rb-home-width" aria-label="The Rarebird foundation">
        <p>One engine.<br /><strong>Evidence you can inspect.</strong></p>
        <div><Cpu size={25} aria-hidden="true" /><span>TypeSafe AI<small>Jev prediction layer</small></span></div>
        <div><Newspaper size={24} aria-hidden="true" /><span>Source-linked news<small>Fresh headlines. Original links.</small></span></div>
        <div><Braces size={25} aria-hidden="true" /><span>Built in the open<small>MIT licensed · MCP + REST</small></span></div>
      </section>

      <section className="rb-home-width rb-home-section" id="prediction-engine" aria-labelledby="prediction-title">
        <div className="rb-home-research">
          <div className="rb-home-research-copy"><span className="rb-home-label">A question. A window. An estimate.</span><h2 id="prediction-title">A market question.<br /><span>With the evidence<br />left in view.</span></h2><p>Define what might happen. Give it a deadline. Let Jev evaluate the headline evidence and return a probability, with uncertainty kept visible.</p><a className="rb-home-button" href="/docs/connect#jev-predictions">Meet the prediction engine <ArrowUpRight size={16} aria-hidden="true" /></a><a className="rb-home-dark-link" href={REPO + "/blob/main/docs/PREDICTIONS.md"}>See how it is built <ArrowRight size={15} aria-hidden="true" /></a></div>
          <div className="rb-home-prediction-preview">
            <div className="rb-home-preview-top"><span><Sparkles size={14} aria-hidden="true" /> Prediction brief</span><span>EXAMPLE / NOT EVALUATED</span></div>
            <div className="rb-home-prediction-meta"><span>NVDA</span><span><Clock3 size={12} aria-hidden="true" /> 30-day horizon</span></div>
            <h3>Will NVIDIA raise its<br />revenue guidance?</h3>
            <p className="rb-home-prediction-sub">One event. Two observable outcomes.</p>
            <div className="rb-home-resolution"><div><span>YES</span><p>NVIDIA publicly raises its revenue guidance within the forecast window.</p></div><div><span>NO</span><p>No such increase is announced before the deadline.</p></div></div>
            <div className="rb-home-prediction-evidence"><span><Newspaper size={15} aria-hidden="true" /> Fresh reporting</span><span><Fingerprint size={15} aria-hidden="true" /> Source links</span><span><Cpu size={15} aria-hidden="true" /> Jev</span></div>
            <p className="rb-home-preview-foot">A model estimate is returned only after an explicit request with relevant evidence.</p>
          </div>
        </div>
        <div className="rb-home-engine-note"><ShieldCheck size={16} aria-hidden="true" /><p>The first Jev integration uses collected headlines. Market observations are available in the workspace; adding them to Jev is next. Forecast accuracy has not yet been validated.</p></div>
      </section>

      <section className="rb-home-section rb-home-width rb-home-principles" aria-labelledby="evidence-title">
        <header><span className="rb-home-label">Open every part of the picture</span><h2 id="evidence-title">More than a probability.<br /><span>A view you can examine.</span></h2><p>Keep the question, the evidence and the uncertainty together. A useful market view should let you look closer.</p></header>
        <div className="rb-home-principle-grid">
          <article><div className="rb-home-principle-art rb-home-source-art" aria-hidden="true"><span><Newspaper size={20} /> Original reporting</span><i /><span><Globe size={20} /> Publisher + timestamp</span></div><span className="rb-home-feature-number">01 / THE EVIDENCE</span><h3>Keep the sources close.</h3><p>Open the original report. Check when it was published. Know exactly which headlines were supplied to the model.</p></article>
          <article><div className="rb-home-principle-art rb-home-state-art" aria-hidden="true"><span><Check size={16} /> Relevant evidence</span><span><Clock3 size={16} /> Uncertain estimate</span><span><Radio size={16} /> Missing coverage</span></div><span className="rb-home-feature-number">02 / THE UNCERTAINTY</span><h3>Leave room for unknowns.</h3><p>A borderline estimate stays uncertain. Missing or unrelated evidence produces no prediction, with the coverage limits kept visible.</p></article>
          <article><div className="rb-home-principle-art rb-home-record-art" aria-hidden="true"><span>Question</span><i /><span>Deadline</span><i /><span>Outcome</span></div><span className="rb-home-feature-number">03 / THE QUESTION</span><h3>Make the outcome testable.</h3><p>Give every question a fixed window and clear yes/no criteria. Automatic outcome tracking and calibration evaluation are planned.</p></article>
        </div>
      </section>

      <section className="rb-home-section rb-home-connect" id="connect-agent" aria-labelledby="connect-title"><div className="rb-home-width rb-home-connect-grid">
        <div><span className="rb-home-label">Fits into your workflow</span><h2 id="connect-title">Your agent.<br /><span>A richer view<br />of the markets.</span></h2><p>Connect the evidence to a compatible assistant over MCP. Build explicit Jev prediction requests into your own workflow over REST.</p><a className="rb-home-text-link" href="/docs/quickstart">Connect your agent <ArrowRight size={17} aria-hidden="true" /></a></div>
        <div className="rb-home-connect-card"><div className="rb-home-code-heading"><span><Braces size={19} aria-hidden="true" /> Rarebird for agents</span><span>MCP + REST</span></div><div className="rb-home-endpoint"><label htmlFor="home-mcp-url">MCP connection URL · news and market evidence</label><input id="home-mcp-url" value={RAREBIRD_MCP_URL} readOnly spellCheck={false} /><CopyButton text={RAREBIRD_MCP_URL} label="Copy MCP URL" className="rb-home-copy" /></div><div className="rb-home-question"><span>START WITH THE EVIDENCE</span><p>&ldquo;What changed with NVIDIA?<br />Show me the sources and timestamps.&rdquo;</p></div><div className="rb-home-connect-foot"><span><Check size={14} aria-hidden="true" /> Public evidence reads need no key</span><a href="/docs/connect#jev-predictions">Explore Jev REST <ArrowUpRight size={14} aria-hidden="true" /></a></div></div>
      </div></section>

      <section className="rb-home-section rb-home-width rb-home-build" id="build-history" aria-labelledby="build-title"><div className="rb-home-open-mark" aria-hidden="true"><Code2 size={66} strokeWidth={1} /><span>OPEN SOURCE / MIT LICENSED</span></div><div><span className="rb-home-label">Built in the open</span><h2 id="build-title">Inspect the engine.<br /><span>Help shape what’s next.</span></h2><p>Read the questions, the thresholds and the code. Help connect better evidence and make future estimates measurable.</p><div className="rb-home-actions"><a className="rb-home-button rb-home-button-secondary" href={REPO}><GitFork size={16} aria-hidden="true" /> Explore GitHub <ArrowUpRight size={15} aria-hidden="true" /></a><a className="rb-home-text-link" href={REPO + "/blob/main/docs/PREDICTIONS.md"}>Engine methodology <ArrowUpRight size={15} aria-hidden="true" /></a></div></div></section>

      <section className="rb-home-section rb-home-width rb-home-questions" aria-labelledby="questions-title"><header><span className="rb-home-label">Before you dive in</span><h2 id="questions-title">Good questions.<br /><span>Clear answers.</span></h2><a className="rb-home-text-link" href="/faq">More about Rarebird <ArrowUpRight size={16} aria-hidden="true" /></a></header><div>{QUESTIONS.map(item => <details key={item.question}><summary>{item.question}<ChevronDown size={18} aria-hidden="true" /></summary><p>{item.answer}</p></details>)}</div></section>

      <section className="rb-home-closing" aria-labelledby="closing-title"><div className="rb-home-width"><span className="rb-home-label">Stay curious about what comes next</span><h2 id="closing-title">The next question<br />is yours.</h2><div className="rb-home-actions"><a className="rb-home-button" href="/app/stocks">Explore the markets <ArrowUpRight size={16} aria-hidden="true" /></a><a className="rb-home-text-link" href="/docs/connect#jev-predictions">Build with Jev <ArrowRight size={16} aria-hidden="true" /></a></div><p>App and agent free through {EARLY_ACCESS_END}. <a href="/pricing">See pricing</a></p><div className="rb-home-closing-wordmark" aria-hidden="true"><BrandWordmark width={654} /></div></div></section>
    </main>
    <SiteFooter description="Market questions. Evidence. Clear probabilities." />
  </>;
}
