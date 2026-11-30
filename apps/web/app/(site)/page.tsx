import { redirect } from "next/navigation";
import { legacyMarketDestination } from "@/lib/legacy-market-link";
import { ArrowRight, ArrowUpRight, Braces, Check, ChevronDown, Clock3, Code2, FileText, Fingerprint, GitFork, Globe, Newspaper, Radio, Search } from "lucide-react";
import HomeNavigation from "@/components/site/home-navigation";
import HomeWorkflow from "@/components/site/home-workflow";
import SiteFooter from "@/components/site/site-footer";
import CopyButton from "@/components/site/copy-button";
import { RAREBIRD_MCP_URL } from "@/components/site/connection-details";
import { EARLY_ACCESS_END } from "@/components/site/access-offer";
import "./rarebird-home.css";

const TITLE = "Rarebird | Follow the markets. Understand the move.";
const DESCRIPTION = "Source-linked stock and crypto research for you and your AI agent. Explore the markets, inspect the evidence, and follow what changes with MCP and REST.";
const REPO = "https://github.com/thepeternemec/rarebird";

export const metadata = {
  title: TITLE, description: DESCRIPTION, alternates: { canonical: "/" },
  openGraph: { title: TITLE, description: DESCRIPTION, url: "/", siteName: "Rarebird", type: "website" },
  twitter: { card: "summary_large_image", title: TITLE, description: DESCRIPTION },
};

const QUESTIONS = [
  { question: "What can I explore in Rarebird?", answer: <>The <a href="/app/stocks">Stocks workspace</a> brings prices, reporting and screening evidence together. The <a href="/app/crypto">Crypto workspace</a> puts coin prices beside relevant reporting. Coverage varies by asset and provider; each view keeps source and freshness information visible.</> },
  { question: "Can I use it with my AI assistant?", answer: <>Yes. Add the remote MCP URL to a compatible client, or use the same public data over REST. Start with the <a href="/docs/quickstart">connection guide</a>. Public reads do not require an account key.</> },
  { question: "Does connecting an agent turn on alerts?", answer: "No. MCP lets your agent request data and follow changes using cursors. Automatic delivery requires a separately configured, signed webhook. Saving an asset in the app only saves it in that browser." },
  { question: "Is a stock setup a trading recommendation?", answer: "No. A setup means a stock met experimental screening rules during the regular US session. Screening requires 66 aligned closed minutes and current data. Setups can be held, invalidated or expire. They are a reason to investigate, not a promise of returns, and Rarebird does not place trades." },
  { question: "Is Rarebird open source?", answer: <>Yes, under the MIT license. Browse the <a href={REPO}>source code</a>, inspect the screening policy, or follow the local development guide. Self-hosting populated feeds requires the appropriate provider credentials and storage.</> },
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
            <a className="rb-home-announcement" href={REPO}><GitFork size={13} aria-hidden="true" /> Open source. Open to a closer look. <ArrowUpRight size={13} aria-hidden="true" /></a>
            <h1 id="home-title" tabIndex={-1}>Follow the markets.<br /><span>Understand the move.</span></h1>
            <p className="rb-home-lede">Prices tell you what moved. Rarebird helps you investigate why.<br className="rb-home-desktop-break" /> Stock and crypto evidence, connected to you and your AI agent.</p>
            <div className="rb-home-actions"><a className="rb-home-button" href="/app/stocks">Explore the markets <ArrowUpRight size={16} /></a><a className="rb-home-button rb-home-button-secondary" href="#connect-agent">Connect your agent <ArrowRight size={16} /></a></div>
          </div>
          <HomeWorkflow />
        </div>
      </section>

      <section className="rb-home-foundation rb-home-width" aria-label="Built on open foundations">
        <p>Made for curious people.<br /><strong>And the agents they work with.</strong></p>
        <div><GitFork size={23} /><span>Open source<small>MIT licensed</small></span></div>
        <div><Braces size={25} /><span>MCP + REST<small>The same source evidence</small></span></div>
        <div><Globe size={25} /><span>Stocks + crypto<small>Two connected workspaces</small></span></div>
      </section>

      <section className="rb-home-width rb-home-section" id="how-it-works" aria-labelledby="research-title">
        <div className="rb-home-research">
          <div className="rb-home-research-copy"><span className="rb-home-label">Less tab-hopping. More understanding.</span><h2 id="research-title">One asset.<br />A much clearer<br /><span>picture.</span></h2><p>Go from a name on your watchlist to its price, original reporting and available market evidence. All in the same workspace.</p><a className="rb-home-button" href="/app/stocks">Find your next question <ArrowUpRight size={16} /></a><a className="rb-home-dark-link" href="/app/crypto">More interested in crypto? <ArrowRight size={15} /></a></div>
          <div className="rb-home-evidence-preview">
            <div className="rb-home-preview-top"><span><Search size={14} /> Explore an asset</span><span>Example view</span></div>
            <div className="rb-home-preview-asset"><div><span className="rb-home-stock-monogram">N</span><div><strong>NVIDIA</strong><small>NVDA / US equity</small></div></div><span className="rb-home-preview-tag">Research</span></div>
            <div className="rb-home-evidence-stack">
              <article><span className="rb-home-evidence-icon"><Newspaper size={21} /></span><div><small>01 / THE REPORTING</small><h3>Go straight to the source.</h3><p>Original headlines, publisher links and publication times.</p></div><ArrowUpRight size={17} /></article>
              <article><span className="rb-home-evidence-icon"><Radio size={21} /></span><div><small>02 / THE MARKET</small><h3>Put the move in perspective.</h3><p>Available price observations, screening checks and data holds.</p></div><ArrowUpRight size={17} /></article>
              <article><span className="rb-home-evidence-icon"><Clock3 size={21} /></span><div><small>03 / THE FOLLOW-THROUGH</small><h3>Keep the record, not the guess.</h3><p>Setup history, expiry and later observed outcomes.</p></div><ArrowUpRight size={17} /></article>
            </div>
            <p className="rb-home-preview-foot"><Fingerprint size={14} /> Sources and timestamps stay with the evidence.</p>
          </div>
        </div>
      </section>

      <section className="rb-home-section rb-home-width rb-home-principles" id="agent-workflow" aria-labelledby="evidence-title">
        <header><span className="rb-home-label">Look closer</span><h2 id="evidence-title">More than a number.<br /><span>The evidence behind it.</span></h2><p>A price move is a starting point. See what was reported, what was measured, and what still needs checking.</p></header>
        <div className="rb-home-principle-grid">
          <article><div className="rb-home-principle-art rb-home-source-art" aria-hidden="true"><span><Newspaper size={20} /> Original reporting</span><i /><span><Globe size={20} /> Publisher + timestamp</span></div><h3>Sources, not loose claims.</h3><p>Follow a headline back to its publisher. Keep reported facts separate from interpretation and possible explanations.</p></article>
          <article><div className="rb-home-principle-art rb-home-state-art" aria-hidden="true"><span><Check size={16} /> Measured</span><span><Clock3 size={16} /> Warming up</span><span><Radio size={16} /> Held for data</span></div><h3>Know what you don't know.</h3><p>Coverage and freshness are part of the answer. An unavailable reading is not zero activity, and a held setup is not an alert.</p></article>
          <article><div className="rb-home-principle-art rb-home-record-art" aria-hidden="true"><span>Detected</span><i /><span>+15 min</span><i /><span>+60 min</span></div><h3>A record you can revisit.</h3><p>A stock setup keeps its identity as conditions change. Check its lifecycle and later observations instead of losing the original context.</p></article>
        </div>
      </section>

      <section className="rb-home-section rb-home-connect" id="connect-agent" aria-labelledby="connect-title"><div className="rb-home-width rb-home-connect-grid">
        <div><span className="rb-home-label">Your assistant. Better informed.</span><h2 id="connect-title">Give your agent<br /><span>a window into<br />the markets.</span></h2><p>Connect Rarebird once. Let your compatible assistant retrieve source-linked evidence when you ask a market question.</p><a className="rb-home-text-link" href="/docs/quickstart">Read the connection guide <ArrowRight size={17} /></a></div>
        <div className="rb-home-connect-card"><div className="rb-home-code-heading"><span><Braces size={19} /> Remote MCP server</span><span>Streamable HTTP</span></div><div className="rb-home-endpoint"><label htmlFor="home-mcp-url">Add this URL to your agent</label><input id="home-mcp-url" value={RAREBIRD_MCP_URL} readOnly spellCheck={false} /><CopyButton text={RAREBIRD_MCP_URL} label="Copy MCP URL" className="rb-home-copy" /></div><div className="rb-home-question"><span>THEN ASK SOMETHING LIKE</span><p>&ldquo;What's happening with NVIDIA?<br />Show me the sources and what to check next.&rdquo;</p></div><div className="rb-home-connect-foot"><span><Check size={14} /> No key needed for public reads</span><a href="/docs">Prefer REST? <ArrowUpRight size={14} /></a></div></div>
      </div></section>

      <section className="rb-home-section rb-home-width rb-home-build" id="build-history" aria-labelledby="build-title"><div className="rb-home-open-mark" aria-hidden="true"><Code2 size={66} strokeWidth={1} /><span>OPEN BY DESIGN</span></div><div><span className="rb-home-label">Nothing behind the curtain</span><h2 id="build-title">Read the rules.<br /><span>Make them better.</span></h2><p>Rarebird is MIT-licensed and built in the open. Inspect the screening policy, explore the code, or help improve the data that agents rely on.</p><div className="rb-home-actions"><a className="rb-home-button rb-home-button-secondary" href={REPO}><GitFork size={16} /> Explore the repository <ArrowUpRight size={15} /></a><a className="rb-home-text-link" href={REPO + "/blob/main/docs/STOCK-SCREENER.md"}>Screening methodology <ArrowUpRight size={15} /></a></div></div></section>

      <section className="rb-home-section rb-home-width rb-home-questions" aria-labelledby="questions-title"><header><span className="rb-home-label">Good questions</span><h2 id="questions-title">A little more<br /><span>before you go.</span></h2><a className="rb-home-text-link" href="/faq">All questions <ArrowUpRight size={16} /></a></header><div>{QUESTIONS.map(item => <details key={item.question}><summary>{item.question}<ChevronDown size={18} aria-hidden="true" /></summary><p>{item.answer}</p></details>)}</div></section>

      <section className="rb-home-closing" aria-labelledby="closing-title"><div className="rb-home-width"><FileText size={30} strokeWidth={1.2} aria-hidden="true" /><h2 id="closing-title">The market keeps moving.<br />Stay curious.</h2><div className="rb-home-actions"><a className="rb-home-button" href="/app/stocks">Start exploring <ArrowUpRight size={16} /></a><a className="rb-home-text-link" href="/app/crypto">Explore crypto <ArrowRight size={16} /></a></div><p>App and agent free through {EARLY_ACCESS_END}. <a href="/pricing">See pricing</a></p></div></section>
    </main>
    <SiteFooter />
  </>;
}
