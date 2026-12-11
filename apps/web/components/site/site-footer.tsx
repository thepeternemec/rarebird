import { ArrowUpRight } from "lucide-react";
import { BrandLockup } from "./brand-mark";
import { EARLY_ACCESS_END } from "./access-offer";
import deploymentMode from "../../../../deployment-mode.json";
import { AGENT_SETUP_HREF, CRYPTO_HREF, SCREENER_HREF } from "@/lib/navigation";
import "./site-footer.css";

const socialLinks = [
  { label: "X", href: "https://x.com/rarebird___", icon: <path d="M18.901 1.153h3.68l-8.04 9.19L24 22.846h-7.406l-5.8-7.584-6.64 7.584H.47l8.6-9.835L0 1.154h7.594l5.243 6.932zm-1.29 19.491h2.039L6.486 3.24H4.298z" /> },
  { label: "LinkedIn", href: "https://www.linkedin.com/company/in-rarebird/", icon: <path d="M20.447 20.452h-3.554v-5.569c0-1.328-.027-3.037-1.852-3.037-1.853 0-2.136 1.445-2.136 2.939v5.667H9.351V9h3.414v1.561h.049c.476-.9 1.637-1.85 3.37-1.85 3.601 0 4.267 2.37 4.267 5.455v6.286zM5.337 7.433a2.062 2.062 0 1 1 0-4.124 2.062 2.062 0 0 1 0 4.124zm1.782 13.019H3.555V9h3.564zM22.225 0H1.771C.792 0 0 .774 0 1.729v20.542C0 23.227.792 24 1.771 24h20.451C23.2 24 24 23.227 24 22.271V1.729C24 .774 23.2 0 22.222 0z" /> },
  { label: "Instagram", href: "https://www.instagram.com/rarebird.network", icon: <><rect x="3" y="3" width="18" height="18" rx="5" fill="none" stroke="currentColor" strokeWidth="1.8" /><circle cx="12" cy="12" r="4" fill="none" stroke="currentColor" strokeWidth="1.8" /><circle cx="17.5" cy="6.5" r="1" /></> },
  { label: "Telegram", href: "https://t.me/rarebirdnetwork", icon: <path d="m23.91 3.79-3.61 17.05c-.272 1.203-.983 1.502-1.994.936l-5.5-4.053-2.654 2.553c-.294.294-.539.539-1.105.539l.395-5.61L19.65 5.897c.444-.395-.097-.615-.69-.22L6.342 13.62.91 11.92c-1.18-.369-1.203-1.18.246-1.746L22.4 1.988c.983-.369 1.843.22 1.51 1.802z" /> },
] as const;

const links = [
  {
    title: "Product",
    items: [
      { href: SCREENER_HREF, label: "Stocks" },
      { href: CRYPTO_HREF, label: "Crypto" },
      { href: "/for-agents", label: "For agents" },
      { href: "/pricing", label: "Pricing" },
    ],
  },
  {
    title: "Developers",
    items: [
      { href: AGENT_SETUP_HREF, label: "Connect your agent" },
      { href: "/docs", label: "Documentation" },
      { href: "/keys", label: "Get a key" },
      { href: "/llms", label: "llms.txt" },
    ],
  },
  {
    title: "Resources",
    items: [
      { href: "/status", label: "Service status" },
      { href: "https://github.com/thepeternemec/rarebird/commits/main/", label: "Build history" },
      { href: "/faq", label: "FAQ" },
    ],
  },
  {
    title: "Legal",
    items: [
      { href: "/legal/terms", label: "Terms" },
      { href: "/legal/cookies", label: "Cookies" },
      { href: "/legal/privacy", label: "Privacy" },
      { href: "mailto:contact@rarebird.network", label: "Contact" },
    ],
  },
] as const;

export default function SiteFooter({ landing = false, compact = false, workspace = false, description }: { landing?: boolean; compact?: boolean; workspace?: boolean; description?: string }) {
  return <footer className={`site rb-site-footer${landing ? " rb-site-footer-landing" : ""}${workspace ? " rb-site-footer-workspace" : ""}`}>
    <div className="wrap">
      <div className="rb-footer-grid">
        <div className={compact && !workspace ? "rb-footer-brand" : "rb-footer-brand rb-footer-brand-stacked"}>
          <a className="rb-footer-home" href="/" aria-label="Rarebird home">
            <BrandLockup />
          </a>
          <p>{description ?? (compact && !workspace ? "Market evidence, in your workflow." : "Source-linked market evidence. Built in the open.")}</p>
          <nav className="rb-footer-social" aria-label="Rarebird social media">
            {socialLinks.map(link => <a key={link.href} href={link.href} aria-label={`Rarebird on ${link.label}`} title={link.label} target="_blank" rel="noopener noreferrer">
              <svg width="18" height="18" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true" focusable="false">{link.icon}</svg>
            </a>)}
          </nav>
        </div>
        <div className="rb-footer-links">
          {links.map(group => <nav key={group.title} aria-label={"Footer " + group.title}>
            <span className="rb-footer-group-title">{group.title}</span>
            <ul>{group.items.map(item => <li key={item.href}><a href={item.href}>{item.label}</a></li>)}</ul>
          </nav>)}
        </div>
      </div>
      <div className="rb-footer-meta">
        <p>{deploymentMode.landingOnly ? "App, API and MCP — coming early 2027." : <>App and agent free through {EARLY_ACCESS_END}</>}</p>
        <a href="https://github.com/thepeternemec/rarebird" aria-label="Rarebird on GitHub">Open source on GitHub <ArrowUpRight size={14} aria-hidden="true" /></a>
      </div>
    </div>
  </footer>;
}
