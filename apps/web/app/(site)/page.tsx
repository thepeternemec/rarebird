import { ArrowDown, ArrowUpRight, ChevronRight, Snowflake } from "lucide-react";
import { PublicPage, PageFAQ } from "@/components/site/public-page";
import { BrandLockup } from "@/components/site/brand-mark";
import { MARKETS_HREF } from "@/lib/navigation";
import { APP_MONTHLY_PRICE } from "@/lib/pricing";
import { pageMetadata } from "@/lib/seo";
import { HeroDots } from "@/components/site/hero-dots";
import HomeSignals from "@/components/site/home-signals";
import "./rarebird-home.css";

const home = pageMetadata("/", "Rarebird | Polymarket News & Prediction Markets",
  "Find the news behind Polymarket odds. Compare market prices, original sources and settlement rules, then check whether the evidence favors Yes or No with TypeSafe AI.");

const share = { url: "/brand/rarebird-polymarket.jpg", width: 1200, height: 630, alt: "Rarebird — The news behind Polymarket odds" };
export const metadata = { ...home,
  openGraph: { ...home.openGraph, images: [share] },
  twitter: { ...home.twitter, images: [share] },
};

const questions = [
  { question: "Why is a story next to a market?", answer: "Rarebird matches reports to the assets in the question. A story about Bitcoin may explain why traders are paying attention, even if it says nothing about whether Bitcoin crossed a particular price. Open the market and choose “Check market fit” for a closer look." },
  { question: "Does 60¢ mean Rarebird gives it a 60% chance?", answer: "No. That price comes from Polymarket. TypeSafe AI evaluates the evidence separately. A highly relevant story can still leave the outcome uncertain." },
  { question: "Can I trade here?", answer: "Rarebird is a research tool. You can follow the contract link to Polymarket. Prices can change, and you can lose your stake." },
  { question: "What does early access include?", answer: `The feed is free to explore without an account or wallet. AI briefs currently have a shared daily limit. Unlimited app usage starts in 2027 for ${APP_MONTHLY_PRICE} a month. Agent API pricing is separate.` },
  { question: "How do I follow the Christmas airdrops?", answer: "Follow Rarebird on X or Telegram for the token announcement. There’s no claim form here and you don’t need to connect a wallet." },
];

function Footer() {
  return <footer className="flight-footer">
    <div className="flight-width">
      <div className="flight-footer-main">
        <a href="/" aria-label="Rarebird home"><BrandLockup /></a>
        <nav aria-label="Product links">
          <a href={MARKETS_HREF}>Markets</a><a href="/pricing">Pricing</a><a href="/docs">Docs</a><a href="/docs/quickstart" id="connect-agent">Connect an agent</a>
          <a href="/status">Status</a><a href="mailto:hello@rarebird.network">Contact</a>
        </nav>
        <nav aria-label="Community">
          <a href="https://x.com/rarebird___">X <ArrowUpRight /></a>
          <a href="https://t.me/rarebirdnetwork">Telegram <ArrowUpRight /></a>
          <a href="https://www.linkedin.com/company/in-rarebird/">LinkedIn <ArrowUpRight /></a>
          <a href="https://www.instagram.com/rarebird.network">Instagram <ArrowUpRight /></a>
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
        <div className="flight-width flight-stage">
          <div className="flight-intro">
            <a className="flight-alert" href="#airdrop"><Snowflake size={15} aria-hidden="true" />Christmas token drop &amp; airdrops<ChevronRight size={14} aria-hidden="true" /></a>
            <h1 id="home-title" tabIndex={-1}>The news behind<br /><span>Polymarket odds.</span></h1>
            <p>Rarebird connects market questions to breaking news. See how the price moved and check whether the story counts for Yes or No.</p>
            <div className="flight-actions">
              <a className="flight-button" href="#openings">Explore the feed <ArrowDown size={18} aria-hidden="true" /></a>
              <a className="flight-text" href="#prediction-engine">How it works <ChevronRight size={17} aria-hidden="true" /></a>
            </div>
            <a className="flight-plan-note" href="#pricing">Free today · Unlimited for {APP_MONTHLY_PRICE}/month in 2027</a>
          </div>
          <HeroDots />
        </div>
      </section>

      <HomeSignals />
      <noscript><p className="flight-width">Enable JavaScript for the feed or visit <a href="https://polymarket.com">Polymarket</a> directly.</p></noscript>

      <section className="flight-width flight-method" id="prediction-engine" aria-labelledby="attention-process-title">
        <div id="how-attention-works" data-reveal>
          <div className="flight-kicker">How it works</div>
          <h2 id="attention-process-title">What counts<br />as <em>Yes?</em></h2>
          <p>Say a market asks whether a token will start trading by Friday. An exchange announces a listing on Thursday. Trading starts on Monday.</p>
          <p><strong>The announcement alone doesn’t settle the market.</strong> The rule requires trading to begin by Friday.</p>
          <a className="flight-text" href="/app/markets?venue=polymarket">Explore Polymarket <ArrowUpRight size={18} aria-hidden="true" /></a>
        </div>
        <ol>
          <li data-reveal><span>01</span><div><h3>Pick a question</h3><p>See the outcome price and how many percentage points it moved over the past day.</p></div></li>
          <li data-reveal><span>02</span><div><h3>Check the story against the rules</h3><p>Read the original source. Choose “Check market fit” to ask Jev by TypeSafe AI whether the news supports either outcome or leaves the question open.</p></div></li>
          <li data-reveal><span>03</span><div><h3>Follow what changes</h3><p>Save a signal in the app. When you return, compare its price with the one you saved, or share a timestamped card with your group.</p></div></li>
        </ol>
      </section>

      <div className="flight-width flight-updates">
        <section id="pricing" aria-labelledby="plan-heading" data-reveal>
          <div className="flight-kicker">Starting in 2027</div>
          <h2 id="plan-heading">Unlimited access</h2>
          <p className="flight-price"><strong>{APP_MONTHLY_PRICE}</strong> / month</p>
          <p>Unlimited use of the Rarebird app, including AI briefs. Early access is free today with a shared daily limit on briefs.</p>
          <a href="/pricing" className="flight-text">See pricing <ArrowUpRight size={17} aria-hidden="true" /></a>
        </section>
        <section id="airdrop" aria-labelledby="drop-heading" data-reveal>
          <div className="flight-kicker"><Snowflake size={16} aria-hidden="true" />Christmas 2026</div>
          <h2 id="drop-heading">Rarebird token drop<br />&amp; airdrops</h2>
          <p>Coming this Christmas. Follow our official channels for dates and eligibility details.</p>
          <div className="flight-actions">
            <a href="https://x.com/rarebird___" className="flight-text">Follow on X <ArrowUpRight size={17} aria-hidden="true" /></a>
            <a href="https://t.me/rarebirdnetwork" className="flight-text">Telegram <ArrowUpRight size={17} aria-hidden="true" /></a>
          </div>
        </section>
      </div>
      <section className="flight-width flight-faq" aria-labelledby="questions-title">
        <h2 id="questions-title" data-reveal>Common questions</h2>
        <PageFAQ items={questions} />
      </section>
    </PublicPage>
  </div>;
}
