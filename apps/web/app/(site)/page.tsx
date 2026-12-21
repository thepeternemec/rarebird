import { ArrowDown, ArrowUpRight, ChartNoAxesCombined, Newspaper, Radio, ScanLine, TrendingUp } from "lucide-react";
import { PublicPage, PageFAQ } from "@/components/site/public-page";
import { APP_MONTHLY_PRICE } from "@/lib/pricing";
import { pageMetadata } from "@/lib/seo";
import TerrainMotion from "@/components/site/terrain-motion";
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
        <div className="flight-width flight-stage">
          <div className="flight-intro">
            <div className="flight-kicker"><Radio size={19} aria-hidden="true" />Prediction market signals</div>
            <h1 id="home-title" tabIndex={-1}>Catch the news<br /> before <span>odds move.</span></h1>
            <p>See which stock and crypto stories are developing. Compare price moves with the odds on Polymarket and Hyperliquid.</p>
            <div className="flight-actions">
              <a className="flight-button" href="/app">Explore signals <ArrowUpRight size={19} aria-hidden="true" /></a>
              <a className="flight-text" href="#prediction-engine">How it works <ArrowDown size={17} aria-hidden="true" /></a>
            </div>
          </div>
          <div className="flight-landscape">
            <div role="img" aria-label="Illustration of a news report arriving before a change in market odds">
              <img src="/brand/signal-terrain.webp" srcSet="/brand/signal-terrain-small.webp 900w, /brand/signal-terrain.webp 1800w"
                sizes="(max-width: 760px) min(103vw, 560px), min(56vw, 760px)" width="1800" height="1100" alt="" fetchPriority="high" />
              <div className="flight-pin flight-news"><span><Newspaper size={16} />News breaks</span></div>
              <div className="flight-pin flight-odds"><span><TrendingUp size={17} />Odds move</span></div>
            </div>
            <TerrainMotion />
          </div>
        </div>
      </section>

      <HomeSignals />
      <noscript><p className="flight-width">Enable JavaScript to see the latest signals or visit <a href="https://polymarket.com">Polymarket</a> directly.</p></noscript>

      <section className="flight-width flight-method" id="prediction-engine" aria-labelledby="attention-process-title">
        <div id="how-attention-works" data-reveal>
          <div className="flight-kicker"><ScanLine size={17} aria-hidden="true" />How it works</div>
          <h2 id="attention-process-title">Has the market priced it in?</h2>
          <p>A crypto exchange announces a new listing. The market asks whether trading will start by Friday. The crucial detail is the start date.</p>
          <a className="flight-text" href="/app/markets?venue=polymarket">Explore Polymarket <ArrowUpRight size={17} aria-hidden="true" /></a>
        </div>
        <ol>
          <li data-reveal><Newspaper aria-hidden="true" /><div><h3>Find the original report</h3><p>Jev by TypeSafe AI checks which asset the story covers, what’s new and how much it matters.</p></div></li>
          <li data-reveal><ChartNoAxesCombined aria-hidden="true" /><div><h3>Check the reaction</h3><p>When data is available, Rarebird compares one-minute crypto prices and sampled odds around publication. If both stay quiet, the story may qualify as an early signal.</p></div></li>
          <li data-reveal><ScanLine aria-hidden="true" /><div><h3>Read the contract</h3><p>Open a Polymarket question and select “Check market fit” to see whether the reporting supports Yes, No or neither under the settlement rules.</p></div></li>
        </ol>
      </section>

      <section className="flight-width flight-plan" id="pricing" aria-labelledby="plan-heading" data-reveal>
        <div>
          <div className="flight-kicker">App pricing</div>
          <h2 id="plan-heading">Free during early access.</h2>
          <p>Explore the feed without an account or wallet. AI briefs currently have a shared daily limit.</p>
        </div>
        <div>
          <h3>{APP_MONTHLY_PRICE}<small> / month</small></h3>
          <p>Unlimited app usage starting in 2027.</p>
          <a href="/pricing" className="flight-text">See pricing <ArrowUpRight size={17} aria-hidden="true" /></a>
        </div>
      </section>
      <section className="flight-width flight-faq" aria-labelledby="questions-title">
        <div data-reveal>
          <h2 id="questions-title">Common questions</h2>
          <a className="flight-text" href="/docs">Read the docs <ArrowUpRight size={16} aria-hidden="true" /></a>
        </div>
        <PageFAQ items={questions} />
      </section>
    </PublicPage>
  </div>;
}
