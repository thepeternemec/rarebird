"use client";

import { useEffect, useId, useRef, useState } from "react";
import { WORKSPACE_LINKS, MARKETS_HREF } from "@/lib/navigation";
import Link from "next/link";
import { Search, ArrowRight, BookOpen, CircleHelp, Code2, GitFork, Layers3 } from "lucide-react";
import { BrandLockup } from "./brand-mark";
import { PixelArrowUpRight, PixelChevronDown } from "./interface-icons";
import MobileNavigation from "./mobile-navigation";
import AccountNav from "../auth/account-nav";
import deploymentMode from "../../../../deployment-mode.json";
import ThemeToggle from "./theme-toggle";
import "./mobile-navigation.css";

const REPO = "https://github.com/thepeternemec/rarebird";
const GROUPS = [
  { label: "Developers", eyebrow: "Build on the same evidence", description: "Open source. Typed answers. Your workflow.", links: [
    { href: "/docs/quickstart", label: "Connect your agent", description: "Read news and market evidence over MCP", icon: Code2 },
    { href: "/docs", label: "Documentation", description: "Guides, coverage and API examples", icon: BookOpen },
  ] },
  { label: "Resources", eyebrow: "Look under the hood", description: "Know what is available, and what is still being built.", links: [
    { href: "/faq", label: "Help & FAQ", description: "Answers to a few good questions", icon: CircleHelp },
    { href: REPO + "/commits/main/", label: "Build history", description: "Follow the latest changes", icon: GitFork },
    { href: "/docs/data", label: "Data coverage", description: "Providers, assets and evidence boundaries", icon: Layers3 },
  ] },
];
const MOBILE_LINKS = [
  ...(deploymentMode.authEnabled && !deploymentMode.landingOnly ? [{ href: "/account", label: "Your account", description: "Sign in and manage agent access" }] : []),
  ...GROUPS[0]!.links,
  { href: "/pricing", label: "Pricing", description: "Early access and planned membership" },
];

/** `insideApp` hides the redundant "Open app" entry: the visitor is already there. */
export default function HomeNavigation({ active, contentId = "home-title", insideApp = false }: { active?: string; contentId?: string; insideApp?: boolean }) {
  const [expanded, setExpanded] = useState<string | null>(null);
  const nav = useRef<HTMLElement>(null);
  const closeTimer = useRef<number | null>(null);
  const id = useId();

  const cancelClose = () => {
    if (closeTimer.current !== null) { window.clearTimeout(closeTimer.current); closeTimer.current = null; }
  };
  const openGroup = (label: string) => { cancelClose(); setExpanded(label); };
  const scheduleClose = () => {
    cancelClose();
    closeTimer.current = window.setTimeout(() => setExpanded(null), 140);
  };
  useEffect(() => cancelClose, []);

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
      <a className="rb-home-logo" href="/" aria-label="Rarebird home"><BrandLockup /></a>
      <div className="rb-home-nav-links">
        {GROUPS.map(group => <div className="rb-home-nav-group" key={group.label} onPointerEnter={() => openGroup(group.label)} onPointerLeave={scheduleClose}>
          <button type="button" aria-expanded={expanded === group.label} aria-controls={`${id}-${group.label}`} onClick={() => setExpanded(expanded === group.label ? null : group.label)}>{group.label}<PixelChevronDown /></button>
          <div className="rb-home-nav-popover" id={`${id}-${group.label}`} hidden={expanded !== group.label}>
            <div className="rb-home-nav-intro"><span className="rb-home-nav-kicker">{group.label}</span><strong>{group.eyebrow}</strong><p>{group.description}</p><a href="/#prediction-engine" onClick={() => setExpanded(null)}>Meet Rarebird <ArrowRight size={15} /></a></div>
            <div className="rb-home-nav-options">{group.links.map(link => <a key={link.href} href={link.href} onClick={() => setExpanded(null)}><span className="rb-home-nav-link-icon"><link.icon size={20} strokeWidth={1.5} aria-hidden="true" /></span><span><strong>{link.label}</strong><small>{link.description}</small></span><PixelArrowUpRight size={14} /></a>)}</div>
          </div>
        </div>)}
        <a href="/pricing" aria-current={active === "/pricing" ? "page" : undefined}>Pricing</a>
      </div>
      {!insideApp && <form className="rb-quick-search" role="search" action={MARKETS_HREF}>
        <Search size={16} aria-hidden="true" />
        <input type="search" name="q" maxLength={80} required placeholder="Search markets" aria-label="Search markets" />
        <select aria-label="Market type" defaultValue={MARKETS_HREF} onChange={event => {
          const form = event.currentTarget.form!;
          form.action = event.currentTarget.value;
          form.querySelector("input")!.focus();
        }}>
          {WORKSPACE_LINKS.map(link => <option key={link.href} value={link.href}>{link.href === MARKETS_HREF ? "Odds" : link.label}</option>)}
        </select>
      </form>}
      <div className="rb-home-nav-actions">{deploymentMode.authEnabled && !deploymentMode.landingOnly && <AccountNav />}<a className="rb-home-nav-docs" href="/docs" aria-current={active?.startsWith("/docs") ? "page" : undefined}>Docs</a><ThemeToggle />{!insideApp && <a className="rb-home-nav-open" href="/app">Open app <PixelArrowUpRight size={14} /></a>}</div>
      <MobileNavigation links={MOBILE_LINKS} variant="landing" active={active} showAppLink={!insideApp} />
    </nav>
    <nav className="rb-app-nav" aria-label="Rarebird workspace">
      <Link href="/" prefetch={false} aria-current={active === "/" ? "page" : undefined}>Overview</Link>
      <Link href="/app" prefetch={false} aria-current={active === "/app" ? "page" : undefined}>Openings</Link>
      {WORKSPACE_LINKS.map(link => <Link key={link.href} href={link.href} prefetch={false} aria-current={active === link.href ? "page" : undefined}>{link.label}</Link>)}
    </nav>
  </header>;
}
