import { ArrowDown, ArrowUpRight, AudioLines, CodeXml, Radio, ScanSearch, Waypoints } from "lucide-react";
import { PublicPage, PageFAQ } from "@/components/site/public-page";
import { BrandLockup } from "@/components/site/brand-mark";
import { MARKETS_HREF } from "@/lib/navigation";
import { pageMetadata } from "@/lib/seo";
import SignalExamples from "./signal-examples";
import "./rarebird-home.css";

const home = pageMetadata("/", "Rarebird | AI Signals for Prediction Markets",
  "Rarebird matches breaking news to Polymarket questions. See how TypeSafe AI weighs the evidence against the rules and whether the odds have moved.");
const share = { url: "/brand/prediction-signals.jpg", width: 1200, height: 630, alt: "Rarebird prediction market signals. Has the market priced it in?" };
export const metadata = {
  ...home,
  icons: { icon: { url: "/brand/rarebird-r.svg", type: "image/svg+xml", sizes: "any" } },
  openGraph: { ...home.openGraph, images: [share] },
  twitter: { ...home.twitter, images: [share] },
};

const questions = [
  { question: "What does a signal tell me?", answer: "A signal pairs a news story with a specific market. It shows which outcome the news may favor, how strong the evidence is and whether the price appears to reflect it. Always check the source and the market’s closing time." },
  { question: "Is a high relevance score a high chance of winning?", answer: "No. A headline can be highly relevant and still point either way. Relevance measures how closely the story bears on the question. The YES price shows what traders are currently paying." },
  { question: "Does Rarebird place trades?", answer: "No. Rarebird is a research tool. You can inspect the evidence and open the contract on Polymarket. Odds can move before you act, and you can lose your stake." },
  { question: "Do I need an account?", answer: "You can explore the market feed for free during early access. No sign-in or wallet connection is required. AI analysis is subject to daily limits." },
];

function OpenSignals() {
  return <a className="flight-button" href={MARKETS_HREF}>Explore signals <ArrowUpRight size={19} aria-hidden="true" /></a>;
}

function Footer() {
  return <footer className="flight-footer">
    <div className="flight-width">
      <div className="flight-footer-main">
        <a href="/" aria-label="Rarebird home"><BrandLockup /></a>
        <nav aria-label="Product links">
          <a href={MARKETS_HREF}>Markets</a><a href="/docs">Docs</a><a href="/docs/quickstart" id="connect-agent">Connect an agent</a>
          <a href="/status">Status</a><a href="mailto:hello@rarebird.network">Contact</a>
        </nav>
        <nav aria-label="Community">
          <a href="https://x.com/rarebird___">X <ArrowUpRight /></a>
          <a href="https://t.me/rarebirdnetwork">Telegram <ArrowUpRight /></a>
          <a href="https://github.com/thepeternemec/rarebird">GitHub <ArrowUpRight /></a>
        </nav>
      </div>
      <div className="flight-footer-base">
        <p>© Rarebird · For research only. Trading involves risk.</p>
        <nav aria-label="Legal"><a href="/legal/terms">Terms</a><a href="/legal/privacy">Privacy</a><a href="/legal/cookies">Cookies</a></nav>
      </div>
    </div>
  </footer>;
}

export default function Home() {
  return <div className="flight">
    <PublicPage active="/" className="flight-main" skipTo="home-title" footer={<Footer />}>
      <section className="flight-hero flight-width" aria-labelledby="home-title" data-page-hero>
        <div className="flight-copy">
          <div className="flight-kicker"><AudioLines size={19} aria-hidden="true" />Prediction markets · Stocks · Crypto</div>
          <h1 id="home-title" tabIndex={-1}>Has the market<br /> <span>priced it in?</span></h1>
          <p>See which headlines matter to Polymarket odds, stocks and crypto. Check the evidence behind every TypeSafe AI signal.</p>
          <div className="flight-actions">
            <OpenSignals />
            <a className="flight-button flight-outline" href="#signals">See examples <ArrowDown size={17} aria-hidden="true" /></a>
          </div>
        </div>
        <div className="flight-art" aria-hidden="true">
          <picture>
            <source media="(max-width: 720px)" srcSet="/brand/signal-flight-small.webp" />
            <img src="/brand/signal-flight.webp" width="1440" height="960" alt="" fetchPriority="high" />
          </picture>
          <i /><i /><i /><i />
        </div>
      </section>

      <section id="signals" className="flight-width flight-examples" aria-labelledby="signals-title">
        <header className="flight-heading">
          <h2 id="signals-title"><Radio aria-hidden="true" />Markets to watch</h2>
          <span>Example data</span>
          <a href={MARKETS_HREF}>All markets <ArrowUpRight size={16} aria-hidden="true" /></a>
        </header>
        <SignalExamples />
      </section>

      <section className="flight-width flight-method" id="prediction-engine" aria-labelledby="attention-process-title">
        <div id="how-attention-works">
          <div className="flight-kicker">How it works</div>
          <h2 id="attention-process-title">From headline<br /> to signal.</h2>
          <a className="flight-text" href="https://github.com/thepeternemec/rarebird/blob/main/apps/api/src/lib/markets-judge.ts"><CodeXml size={17} aria-hidden="true" />View the scoring logic <ArrowUpRight size={16} aria-hidden="true" /></a>
        </div>
        <div>
          <ol>
            <li><ScanSearch /><div><h3>Match the story to the rules</h3><p>A token listing announcement can come days before trading starts. Check which event counts and when the market closes.</p></div></li>
            <li><Waypoints /><div><h3>Weigh the evidence</h3><p>Jev from TypeSafe AI checks how much the story changes the case for YES or NO. It can also flag an unclear direction when the evidence is thin.</p></div></li>
            <li><AudioLines /><div><h3>Check the market reaction</h3><p>Compare the news with the odds, trading volume and 24-hour price move. If the market has already reacted, the headline may tell you very little about the next move.</p></div></li>
          </ol>
          <p className="flight-research"><span>GPT-6.3 Astra · Planned</span> Our next research question is whether a second model can catch conflicting reports and ambiguous resolution rules.</p>
        </div>
      </section>

      <section className="flight-width flight-faq" aria-labelledby="questions-title">
        <h2 id="questions-title">Common questions</h2>
        <PageFAQ items={questions} />
      </section>
      <section className="flight-end flight-width" aria-labelledby="explore-title">
        <h2 id="explore-title">What changed today?</h2>
        <OpenSignals />
      </section>
    </PublicPage>
  </div>;
}
