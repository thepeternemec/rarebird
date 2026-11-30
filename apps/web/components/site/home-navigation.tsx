"use client";

import { useEffect, useId, useRef, useState } from "react";
import { ArrowUpRight, ChevronDown, GitFork } from "lucide-react";
import BrandMark from "./brand-mark";
import MobileNavigation from "./mobile-navigation";
import "./mobile-navigation.css";

const MARKETS = [
  { href: "/app/stocks", label: "Stocks", description: "Prices, reporting and developing setups" },
  { href: "/app/crypto", label: "Crypto", description: "Coins, market context and original sources" },
];
const DEVELOPERS = [
  { href: "/docs/quickstart", label: "Connect your agent", description: "Start with the remote MCP server" },
  { href: "/docs", label: "Documentation", description: "Explore tools, data and REST endpoints" },
  { href: "https://github.com/thepeternemec/rarebird", label: "Source code", description: "Read the code. Help build what comes next." },
];
const LINKS = [...MARKETS, ...DEVELOPERS, { href: "/pricing", label: "Pricing", description: "Access and usage details" }];

export default function HomeNavigation() {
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
    <a className="rb-home-skip" href="#home-title">Skip to content</a>
    <nav ref={nav} className="rb-home-nav" aria-label="Main navigation" onBlur={event => {
      if (!event.currentTarget.contains(event.relatedTarget as Node | null)) setExpanded(null);
    }}>
      <a className="rb-home-logo" href="/" aria-label="Rarebird home"><BrandMark size={28} /><span>rarebird</span></a>
      <div className="rb-home-nav-links">
        {[{ label: "Markets", links: MARKETS }, { label: "Developers", links: DEVELOPERS }].map(group => <div className="rb-home-nav-group" key={group.label}>
          <button type="button" aria-expanded={expanded === group.label} aria-controls={`${id}-${group.label}`} onClick={() => setExpanded(expanded === group.label ? null : group.label)}>{group.label}<ChevronDown size={13} /></button>
          <div className="rb-home-nav-popover" id={`${id}-${group.label}`} hidden={expanded !== group.label}>
            {group.links.map(link => <a key={link.href} href={link.href}><span><strong>{link.label}</strong><small>{link.description}</small></span><ArrowUpRight size={16} /></a>)}
          </div>
        </div>)}
        <a href="#how-it-works">How it works</a>
        <a href="/pricing">Pricing</a>
      </div>
      <div className="rb-home-nav-actions"><a className="rb-home-github" href="https://github.com/thepeternemec/rarebird" aria-label="Rarebird on GitHub"><GitFork size={20} /></a><a className="rb-home-nav-open" href="/app/stocks">Open app <ArrowUpRight size={14} /></a></div>
      <MobileNavigation links={LINKS} variant="landing" />
    </nav>
  </header>;
}
