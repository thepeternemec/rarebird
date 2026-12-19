import { ArrowDown, ArrowUpRight, AudioLines, CodeXml, ScanSearch, Waypoints } from "lucide-react";
import { PublicPage, PageFAQ } from "@/components/site/public-page";
import { BrandLockup } from "@/components/site/brand-mark";
import { MARKETS_HREF } from "@/lib/navigation";
import { pageMetadata } from "@/lib/seo";
import HomeMarketFeed from "@/components/site/home-polymarket-feed";
import HomeAssetAttention from "@/components/site/home-asset-attention";
import { HeroDots } from "@/components/site/hero-dots";
import PredictionFrontpage from "@/components/site/prediction-frontpage";
import "./rarebird-home.css";

const home = pageMetadata("/", "Rarebird | Prediction Markets, Crypto & Stocks",
  "Stocks, crypto, Polymarket and Hyperliquid in one live feed. Jev by TypeSafe AI grades the evidence; GPT-6.3 Astra opens it into a clear prediction brief.");
const share = { url: "/brand/markets.jpg", width: 1200, height: 630, alt: "Rarebird — Crypto, stocks and prediction markets" };
export const metadata = {
  ...home,
  openGraph: { ...home.openGraph, images: [share] },
  twitter: { ...home.twitter, images: [share] },
};

const questions = [
  { question: "What does a signal tell me?", answer: "A crypto signal highlights an unusual price move or relevant reporting. On Polymarket, you can check how a story relates to a specific contract. It shows which outcome the news may favor, how strong the evidence is and whether the price appears to reflect it. Always check the source and the market’s closing time." },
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
    <PublicPage active="/" strip={false} className="flight-main" skipTo="home-title" footer={<Footer />}>
      <section className="flight-hero" aria-labelledby="home-title" data-page-hero>
        <HeroDots />
        <div className="flight-width flight-intro">
          <h1 id="home-title" tabIndex={-1}><span>The story behind</span><br /><span>the odds.</span></h1>
          <p>Follow new filings, protocol upgrades and supply changes. See what TypeSafe AI flagged, what to check next and where the odds stand on Polymarket and Hyperliquid.</p>
          <div className="flight-actions">
            <a className="flight-button" href="#openings">Open today’s prediction feed <ArrowUpRight size={22} aria-hidden="true" /></a>
            <a className="flight-text" href={MARKETS_HREF}>Explore prediction markets <ArrowUpRight size={16} aria-hidden="true" /></a>
            <a className="flight-text" href="/app/crypto">Explore crypto <ArrowUpRight size={16} aria-hidden="true" /></a>
          </div>
          <a className="flight-next" href="#hyperliquid">
            <svg viewBox="0 0 80 64" aria-hidden="true" fill="none" stroke="currentColor">
              {Array.from({ length: 10 }, (_, i) => <path key={i} d={`M-5 ${22+i*4} H14 V${15+i*4} H32 V${25+i*4} H50 V${7+i*4} H66 V${i*4} H85`} />)}
            </svg>
            <span><small>Live workspace</small>Hyperliquid perps &amp; HIP-4</span>
            <ArrowDown size={20} aria-hidden="true" />
          </a>
        </div>
      </section>
      <PredictionFrontpage />
      <nav className="home-market-nav flight-width" aria-label="Landing feeds">
        <a href="#polymarket"><span>01</span><span>Polymarket</span><ArrowDown size={15} aria-hidden="true" /></a>
        <a href="#hyperliquid"><span>02</span><span>Hyperliquid</span><ArrowDown size={15} aria-hidden="true" /></a>
        <a href="#stock-attention"><span>03</span><span>Stock attention</span><ArrowDown size={15} aria-hidden="true" /></a>
        <a href="#crypto-attention"><span>04</span><span>Crypto attention</span><ArrowDown size={15} aria-hidden="true" /></a>
      </nav>
      <noscript className="flight-width">
        Enable JavaScript for the feeds or visit <a href="https://polymarket.com">Polymarket</a> and <a href="https://app.hyperliquid.xyz/outcomes">Hyperliquid</a> directly.
      </noscript>
      <HomeMarketFeed />

      <section id="hyperliquid-guide" className="flight-orbit" aria-labelledby="hyperliquid-title">
        <div className="flight-width">
          <header>
            <div data-reveal className="flight-kicker">Hyperliquid · Live workspace</div>
            <h2 id="hyperliquid-title" data-reveal data-reveal-delay="1">When Bitcoin moves,<br /> <span>do the odds follow?</span></h2>
            <p data-reveal data-reveal-delay="2">Compare a BTC, ETH, SOL or HYPE perp move with funding, open interest and saved HIP-4 order books alongside Polymarket. Start with the plain-language prediction-engine read, then open the evidence.</p>
            <a className="flight-button" href="/app/markets?venue=hyperliquid">Open Hyperliquid markets <ArrowUpRight size={18} aria-hidden="true" /></a>
          </header>
          <dl>
            <div data-reveal data-reveal-delay="0"><dt>Hyperliquid perps</dt><dd>Track price, funding and open interest across BTC, ETH, SOL and HYPE.</dd></div>
            <div data-reveal data-reveal-delay="1"><dt>HIP-4 prediction markets</dt><dd>See which contracts are close to their target price and how much time is left.</dd></div>
            <div data-reveal data-reveal-delay="2"><dt>Alongside Polymarket</dt><dd>Check the settlement rules on both venues. Touching a price and closing above it are different bets.</dd></div>
          </dl>
        </div>
      </section>

      <section className="flight-width flight-method" id="prediction-engine" aria-labelledby="attention-process-title">
        <div id="how-attention-works" data-reveal>
          <div className="flight-kicker">TypeSafe AI · How it works</div>
          <h2 id="attention-process-title">Does the news<br /> <span>change the bet?</span></h2>
          <a className="flight-text" href="https://github.com/thepeternemec/rarebird/blob/main/apps/api/src/lib/markets-judge.ts"><CodeXml size={17} aria-hidden="true" />View the scoring logic <ArrowUpRight size={16} aria-hidden="true" /></a>
        </div>
        <div>
          <ol>
            <li data-reveal data-reveal-delay="0"><ScanSearch /><div><h3>Match the story to the rules</h3><p>An exchange announces a listing. Is that enough for Yes, or must trading start before the deadline?</p></div></li>
            <li data-reveal data-reveal-delay="1"><Waypoints /><div><h3>Weigh the evidence</h3><p>Ask Jev from TypeSafe AI to check the reporting against the contract. It can flag when the evidence points neither way.</p></div></li>
            <li data-reveal data-reveal-delay="2"><AudioLines /><div><h3>Check the market reaction</h3><p>Check the odds, volume and 24-hour change. Traders may have priced in the news before you saw the headline.</p></div></li>
          </ol>
        </div>
      </section>

      <HomeAssetAttention />

      <section className="flight-width flight-faq" aria-labelledby="questions-title">
        <h2 id="questions-title" data-reveal>Common <span>questions.</span></h2>
        <PageFAQ items={questions} />
      </section>
      <section className="flight-end" aria-labelledby="explore-title">
        <div className="flight-width" data-reveal>
          <h2 id="explore-title">What changed <span>today?</span></h2>
          <OpenSignals />
        </div>
      </section>
    </PublicPage>
  </div>;
}
