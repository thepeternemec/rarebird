import { ArrowRight, ArrowUpRight, ChartNoAxesCombined, Newspaper, ScanLine, Sparkles } from "lucide-react";
import { PublicPage, PageFAQ } from "@/components/site/public-page";
import { APP_MONTHLY_PRICE } from "@/lib/pricing";
import { pageMetadata } from "@/lib/seo";
import HomeSignals from "@/components/site/home-signals";
import "./rarebird-home.css";

const home = pageMetadata("/", "Rarebird | News Signals for Prediction Markets",
  "Find developing news and compare it with crypto prices and odds on Polymarket and Hyperliquid. Rarebird uses TypeSafe AI to check which stories matter.");

const share = { url: "/brand/rarebird-signals.jpg", width: 1200, height: 630, alt: "Rarebird — News signals for prediction markets" };
export const metadata = { ...home,
  openGraph: { ...home.openGraph, images: [share] },
  twitter: { ...home.twitter, images: [share] },
};

const questions = [
  { question: "What makes a signal early?", answer: "Rarebird looks for a recent, relevant report with price and odds samples on both sides of publication. If the measured moves are small, it flags the story for a closer look. Odds are sampled periodically, so a move between checks can be missed." },
  { question: "Does 60¢ mean Rarebird gives it a 60% chance?", answer: "No. That price comes from the market. TypeSafe AI evaluates the evidence separately. A highly relevant story can still leave the outcome uncertain." },
  { question: "Can I trade on Rarebird?", answer: "Rarebird helps you research a trade. Check the original source, the contract rules and the latest quote on the trading venue before making a decision." },
  { question: "Can I use the feed in my own app?", answer: <>Yes. Read scored news and market data through the <a href="/docs/quickstart">Rarebird API or MCP</a>. Agent pricing is separate from the app subscription.</> },
  { question: "Where can I follow the token announcement?", answer: <span id="airdrop">Follow Rarebird on <a href="https://x.com/rarebird___">X</a> or <a href="https://t.me/rarebirdnetwork">Telegram</a> for updates on the Christmas 2026 token drop and airdrops. There’s no claim form here.</span> },
];

export default function Home() {
  return <div className="flight">
    <PublicPage active="/" strip={false} className="flight-main" skipTo="home-title">
      <section className="flight-hero" aria-labelledby="home-title" data-page-hero>
        <div className="flight-sky" aria-hidden="true">
          <img alt="" src="/brand/blue-sky.webp" fetchPriority="high" width="1717" height="916" />
          <span /><span /><span />
        </div>
        <div className="flight-intro">
          <a className="flight-powered" href="/docs/intelligence">
            <Sparkles size={16} aria-hidden="true" /> Powered by TypeSafe AI <ArrowUpRight size={14} aria-hidden="true" />
          </a>
          <h1 id="home-title" tabIndex={-1}>Find your <em>edge</em> in<br /> prediction markets.</h1>
          <p>Spot breaking news and see how prices and odds are reacting on Polymarket and Hyperliquid.</p>
          <a className="flight-button" href="/app">Explore signals <ArrowRight size={21} strokeWidth={2.25} aria-hidden="true" /></a>
          <span className="flight-free">Free early access <i /> No wallet needed</span>
        </div>
      </section>

      <HomeSignals />
      <noscript><p className="flight-width">Enable JavaScript to see the latest signals or visit <a href="https://polymarket.com">Polymarket</a> directly.</p></noscript>

      <section className="flight-width flight-method" id="prediction-engine" aria-labelledby="attention-process-title">
        <div id="how-attention-works" data-reveal>
          <span className="flight-kicker">How it works</span>
          <h2 id="attention-process-title">Has the market <em>priced it in?</em></h2>
          <p>Say an exchange announces a new listing. A Polymarket contract asks whether trading will start by Friday. Here’s what to check.</p>
        </div>
        <ol>
          <li data-reveal><Newspaper aria-hidden="true" /><h3>Find the source</h3><p>Open the original announcement. Jev by TypeSafe AI checks which asset the story covers, what’s new and how much it matters.</p></li>
          <li data-reveal><ChartNoAxesCombined aria-hidden="true" /><h3>Check the reaction</h3><p>Compare one-minute crypto prices and sampled odds around publication. When both stay quiet, Rarebird can flag an early signal.</p></li>
          <li data-reveal><ScanLine aria-hidden="true" /><h3>Read the contract</h3><p>Does trading actually start by Friday? Choose “Check market fit” to see whether the reporting supports Yes, No or neither.</p></li>
        </ol>
        <a className="flight-text" href="/app/markets?venue=polymarket">Explore Polymarket <ArrowUpRight size={17} aria-hidden="true" /></a>
      </section>
      <section className="flight-width flight-plan" id="pricing" aria-labelledby="plan-heading" data-reveal>
        <div>
          <div className="flight-kicker">Pricing</div>
          <h2 id="plan-heading">Free during early access.</h2>
          <p>Explore the feed without an account or wallet. AI briefs currently have a shared daily limit.</p>
        </div>
        <div>
          <h3>{APP_MONTHLY_PRICE}<small> / month</small></h3>
          <p>Unlimited app usage starting in 2027.</p>
          <a href="/pricing" className="flight-text">See pricing <ArrowUpRight size={17} aria-hidden="true" /></a>
        </div>
      </section>
      <section className="flight-width flight-faq" id="faq" aria-labelledby="questions-title">
        <div data-reveal>
          <h2 id="questions-title">Common questions</h2>
          <a className="flight-text" href="/docs">Read the docs <ArrowUpRight size={16} aria-hidden="true" /></a>
        </div>
        <PageFAQ items={questions} />
      </section>
    </PublicPage>
  </div>;
}
