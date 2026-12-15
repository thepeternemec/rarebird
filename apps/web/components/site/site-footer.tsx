import { ArrowUpRight } from "lucide-react";
import { BrandLockup } from "./brand-mark";
import { EARLY_ACCESS_END } from "./access-offer";
import deploymentMode from "../../../../deployment-mode.json";
import { AGENT_SETUP_HREF, CRYPTO_HREF, SCREENER_HREF } from "@/lib/navigation";
import "./site-footer.css";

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
      { href: "/keys", label: "API access" },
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
      { href: "mailto:hello@rarebird.network", label: "Contact" },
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
        </div>
        <div className="rb-footer-links">
          {links.map(group => <nav key={group.title} aria-label={"Footer " + group.title}>
            <span className="rb-footer-group-title">{group.title}</span>
            <ul>{group.items.map(item => <li key={item.href}><a href={item.href}>{item.label}</a></li>)}</ul>
          </nav>)}
        </div>
      </div>
      <div className="rb-footer-meta">
        <p>{deploymentMode.landingOnly ? "App, API and MCP — coming early 2027." : <>Free early access · Stocks + crypto</>}</p>
        <a href="https://github.com/thepeternemec/rarebird" aria-label="Rarebird on GitHub">Open source on GitHub <ArrowUpRight size={14} aria-hidden="true" /></a>
      </div>
    </div>
  </footer>;
}
