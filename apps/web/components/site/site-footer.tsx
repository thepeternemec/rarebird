import { ArrowUpRight, Map } from "lucide-react";
import { BrandLockup } from "./brand-mark";
import { AGENT_SETUP_HREF, CRYPTO_HREF, EVENTS_HREF, MARKETS_HREF, STOCKS_HREF, VENUE_LINKS } from "@/lib/navigation";
import { PROFILES, type IndexablePath } from "@/lib/seo";
import "./site-footer.css";

type FooterLink = {
  href: IndexablePath | typeof VENUE_LINKS[number]["href"] | "/#prediction-engine" | typeof PROFILES.GitHub | "mailto:hello@rarebird.network";
  label: string;
};

const groups = [
  { title: "Explore", links: [
    { href: EVENTS_HREF, label: "Discover signals" },
    { href: CRYPTO_HREF, label: "Crypto" },
    { href: STOCKS_HREF, label: "Stocks" },
    { href: "/market-checks", label: "Market checks" },
  ] },
  { title: "Prediction markets", links: [
    { href: MARKETS_HREF, label: "All markets" },
    ...VENUE_LINKS,
    { href: "/#prediction-engine", label: "How it works" },
  ] },
  { title: "Developers", links: [
    { href: "/docs", label: "Documentation" },
    { href: AGENT_SETUP_HREF, label: "Connect an agent" },
    { href: "/docs/connect", label: "API & MCP reference" },
    { href: PROFILES.GitHub, label: "GitHub" },
  ] },
  { title: "Support", links: [
    { href: "/pricing", label: "Pricing" },
    { href: "/faq", label: "Help & FAQ" },
    { href: "/status", label: "Service status" },
    { href: "mailto:hello@rarebird.network", label: "Contact support" },
  ] },
] satisfies { title: string; links: FooterLink[] }[];

const icons = {
  X: <path fillRule="evenodd" d="M2 2h6.02l5.1 6.78L19 2h2.5L14.3 10.3 22.9 22h-6l-5.73-7.64L4.55 22H2.04l7.95-9.17L2 2Zm3.49 1.77 12.31 16.46h1.63L7.14 3.77H5.49Z"/>,
  Telegram: <path d="M21.98 4.31c.18-1.42-.7-1.78-1.97-1.25L2.65 9.84c-1.32.53-1.33 1.27-.25 1.6l4.44 1.38c.83.26 1.23.17 1.94-.29l8.76-5.54c.45-.29.81-.05.45.31l-6.92 6.25c-.85.78-.72 1.29.08 1.84l6.58 4.68c1.05.77 1.74.4 2.03-.97.66-3.15 1.91-11.04 2.22-14.79Z"/>,
  Instagram: <><g fill="none" stroke="currentColor" strokeWidth="2"><rect x="3" y="3" width="18" height="18" rx="5"/><circle cx="12" cy="12" r="4.3"/></g><circle cx="17.5" cy="6.6" r="1.15"/></>,
};

export default function SiteFooter({ active }: { active: string }) {
  return <footer className="rb-site-footer">
    <div className="rb-footer-inner">
      <div className="rb-footer-grid">
        <div className="rb-footer-brand">
          <a className="rb-footer-home" href="/" aria-label="Rarebird home"><BrandLockup /></a>
          <p>News and price signals for prediction markets, crypto and stocks.</p>
          <nav aria-label="Community" className="rb-footer-social">
            {(Object.keys(icons) as (keyof typeof icons)[]).map(name =>
              <a key={name} href={PROFILES[name]} aria-label={name} title={name} target="_blank" rel="noopener noreferrer">
                <svg viewBox="0 0 24 24" fill="currentColor" width="19" height="19" aria-hidden="true">{icons[name]}</svg>
              </a>)}
          </nav>
        </div>
        <div className="rb-footer-links">
          {groups.map(group => <nav key={group.title} aria-label={`Footer ${group.title}`}>
            <h2>{group.title}</h2>
            <ul>{group.links.map(({ href, label }) => {
              const external = href.startsWith("https:");
              return <li key={href}>
                <a href={href} id={href === AGENT_SETUP_HREF ? "connect-agent" : undefined}
                  aria-current={href === active && href !== MARKETS_HREF ? "page" : undefined}
                  target={external ? "_blank" : undefined} rel={external ? "noopener noreferrer" : undefined}>
                  {label}{(external || href.startsWith("mailto:")) && <ArrowUpRight size={14} aria-hidden="true" />}
                </a>
              </li>;
            })}</ul>
          </nav>)}
        </div>
      </div>
      <div className="rb-footer-meta">
        <p>© {new Date().getUTCFullYear()} Rarebird <span>For research only. Trading involves risk.</span></p>
        <nav aria-label="Legal and site map">
          <a href="/legal/terms">Terms</a><a href="/legal/privacy">Privacy</a><a href="/legal/cookies">Cookies</a>
          <a href="/sitemap" aria-current={active === "/sitemap" ? "page" : undefined}><Map size={15} aria-hidden="true" />Site map</a>
        </nav>
      </div>
    </div>
  </footer>;
}
