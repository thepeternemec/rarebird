"use client";

import { useEffect, useId, useRef, useState } from "react";
import { ArrowRight, ArrowUpRight, BookOpen, Braces, ChartNoAxesCombined, ChevronDown, CircleHelp, Code2, GitFork, Layers3, Radio, Sparkles } from "lucide-react";
import { BrandWordmark } from "./brand-mark";
import MobileNavigation from "./mobile-navigation";
import "./mobile-navigation.css";

const REPO = "https://github.com/thepeternemec/rarebird";
const GROUPS = [
  { label: "Product", eyebrow: "A clearer view of what comes next", description: "Explore the engine. Stay close to the evidence.", links: [
    { href: "/#prediction-engine", label: "Prediction engine", description: "Questions, evidence and Jev estimates", icon: Sparkles },
    { href: "/app/stocks", label: "Stocks", description: "Prices, reporting and stock setups", icon: ChartNoAxesCombined },
    { href: "/app/crypto", label: "Crypto", description: "Coins, market context and original sources", icon: Layers3 },
    { href: "/#how-it-works", label: "How it works", description: "Follow a question through the engine", icon: Radio },
  ] },
  { label: "Developers", eyebrow: "Build on the same evidence", description: "Open source. Typed answers. Your workflow.", links: [
    { href: "/docs/connect#jev-predictions", label: "Jev API", description: "Set up TypeSafe and send a question", icon: Braces },
    { href: "/docs/quickstart", label: "Connect your agent", description: "Read news and market evidence over MCP", icon: Code2 },
    { href: "/docs", label: "Documentation", description: "Guides, coverage and API examples", icon: BookOpen },
    { href: REPO, label: "Source code", description: "Inspect the engine. Make it better.", icon: GitFork },
  ] },
  { label: "Resources", eyebrow: "Look under the hood", description: "Know what is available, and what is still being built.", links: [
    { href: "/status", label: "Service status", description: "Coverage, freshness and recent checks", icon: Radio },
    { href: "/faq", label: "Help & FAQ", description: "Answers to a few good questions", icon: CircleHelp },
    { href: REPO + "/commits/main/", label: "Build history", description: "Follow the latest changes", icon: GitFork },
    { href: "/docs/data", label: "Data coverage", description: "Providers, assets and evidence boundaries", icon: Layers3 },
  ] },
];
const MOBILE_LINKS = [
  ...GROUPS[0]!.links, ...GROUPS[1]!.links,
  { href: "/pricing", label: "Pricing", description: "Early access and planned membership" },
  { href: "/status", label: "Service status", description: "Coverage, freshness and recent checks" },
];

export default function HomeNavigation({ active, contentId = "home-title" }: { active?: string; contentId?: string }) {
  const [expanded, setExpanded] = useState<string | null>(null);
  const nav = useRef<HTMLElement>(null);
  const id = useId();

  useEffect(() => {
    if (!expanded) return;
    const dismiss = (event: PointerEvent) => {
      if (!nav.current?.contains(event.target as Node)) setExpanded(null);
    };
    const escape = (event: KeyboardEvent) => {
      if (event.key !== "Escape") return;
      nav.current?.querySelector<HTMLButtonElement>('button[aria-expanded="true"]')?.focus();
      setExpanded(null);
    };
    document.addEventListener("pointerdown", dismiss);
    document.addEventListener("keydown", escape);
    return () => {
      document.removeEventListener("pointerdown", dismiss);
      document.removeEventListener("keydown", escape);
    };
  }, [expanded]);

  return <header className="rb-home-header">
    <a className="rb-home-skip" href={`#${contentId}`}>Skip to content</a>
    <nav ref={nav} className="rb-home-nav" aria-label="Main navigation" onBlur={event => {
      if (!event.currentTarget.contains(event.relatedTarget as Node | null)) setExpanded(null);
    }}>
      <a className="rb-home-logo" href="/" aria-label="Rarebird home"><BrandWordmark width={151} /></a>
      <div className="rb-home-nav-links">
        {GROUPS.map(group => <div className="rb-home-nav-group" key={group.label}>
          <button type="button" aria-expanded={expanded === group.label} aria-controls={`${id}-${group.label}`} onClick={() => setExpanded(expanded === group.label ? null : group.label)}>{group.label}<ChevronDown size={12} aria-hidden="true" /></button>
          <div className="rb-home-nav-popover" id={`${id}-${group.label}`} hidden={expanded !== group.label}>
            <div className="rb-home-nav-intro"><span className="rb-home-nav-kicker">{group.label}</span><strong>{group.eyebrow}</strong><p>{group.description}</p><a href="/#prediction-engine" onClick={() => setExpanded(null)}>Meet Rarebird <ArrowRight size={15} /></a></div>
            <div className="rb-home-nav-options">{group.links.map(link => <a key={link.href} href={link.href} onClick={() => setExpanded(null)}><span className="rb-home-nav-link-icon"><link.icon size={20} strokeWidth={1.5} aria-hidden="true" /></span><span><strong>{link.label}</strong><small>{link.description}</small></span><ArrowUpRight size={14} aria-hidden="true" /></a>)}</div>
          </div>
        </div>)}
        <a href="/pricing" aria-current={active === "/pricing" ? "page" : undefined}>Pricing</a>
      </div>
      <div className="rb-home-nav-actions"><a className="rb-home-github" href={REPO} aria-label="Rarebird on GitHub"><GitFork size={19} aria-hidden="true" /></a><a className="rb-home-nav-docs" href="/docs">Docs</a><a className="rb-home-nav-open" href="/app/stocks">Open app <ArrowUpRight size={14} aria-hidden="true" /></a></div>
      <MobileNavigation links={MOBILE_LINKS} variant="landing" active={active} />
    </nav>
  </header>;
}
