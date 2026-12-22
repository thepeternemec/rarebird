"use client";

import { useEffect, useId, useRef, useState } from "react";
import { NAVIGATION_LINKS, WORKSPACE_LINKS, MARKETS_HREF } from "@/lib/navigation";
import Link from "next/link";
import { Star, Compass, ChartNoAxesCombined, Bitcoin, Landmark, Search, ArrowRight, BookOpen, CircleHelp, Code2, MapIcon, Layers3, Terminal } from "lucide-react";
import { BrandLockup } from "./brand-mark";
import { PixelArrowUpRight, PixelChevronDown } from "./interface-icons";
import MobileNavigation from "./mobile-navigation";
import ThemeToggle from "./theme-toggle";
import "./mobile-navigation.css";

const GROUPS = [
  { label: "Markets", eyebrow: "Explore signals", description: "Follow developing reports alongside prices and odds.", links:
    WORKSPACE_LINKS.map(link => ({ ...link, icon: link.href === MARKETS_HREF ? ChartNoAxesCombined : link.href === "/app/crypto" ? Bitcoin : Landmark })),
  },
  { label: "Developers", eyebrow: "Connect to Rarebird", description: "Use market prices and scored news in your agent or app.", links: [
    { href: "/docs/quickstart", label: "Connect your agent", description: "Read news and market evidence over MCP", icon: Code2 },
    { href: "/docs", label: "Documentation", description: "Guides, coverage and API examples", icon: BookOpen },
    { href: "/docs/connect", label: "API & MCP reference", description: "Tool names, parameters and responses", icon: Terminal },
    { href: "/for-agents", label: "For agents", description: "Explore what agents can ask Rarebird", icon: Layers3 },
  ] },
  { label: "Resources", eyebrow: "Using Rarebird", description: "Find a market or learn how to read a signal.", links: [
    { href: "/faq", label: "Help & FAQ", description: "Common questions about Rarebird", icon: CircleHelp },
    { href: "/sitemap", label: "Site map", description: "Browse the full directory", icon: MapIcon },
    { href: "/docs/data", label: "Data coverage", description: "Providers, assets and evidence boundaries", icon: Layers3 },
  ] },
];
// Market tabs and Open app are already directly accessible in the header.
const MOBILE_LINKS = NAVIGATION_LINKS.filter(link =>
  ["/docs", "/docs/quickstart", "/pricing", "/faq", "/status", "/sitemap"].includes(link.href)
);

/** `insideApp` hides the redundant "Open app" entry: the visitor is already there. */
export default function HomeNavigation({ active, contentId = "home-title", insideApp = false }: { active?: string; contentId?: string; insideApp?: boolean }) {
  const home = active === "/" && !insideApp;
  const skyHeader = home || active === "/docs" || active === "/pricing";
  const [expanded, setExpanded] = useState<string | null>(null);
  const nav = useRef<HTMLElement>(null);
  const id = useId();

  useEffect(() => {
    if (!skyHeader) return;
    const header = nav.current?.closest("header");
    const onScroll = () => header?.toggleAttribute("data-scrolled", window.scrollY > 24);
    onScroll();
    window.addEventListener("scroll", onScroll, { passive: true });
    return () => window.removeEventListener("scroll", onScroll);
  }, [skyHeader]);

  useEffect(() => {
    if (!insideApp) return;
    function shortcut(event: KeyboardEvent) {
      if (event.key !== "/" || event.metaKey || event.ctrlKey || event.altKey || event.defaultPrevented ||
        (event.target instanceof HTMLElement && (event.target.isContentEditable || event.target.closest("input,textarea,select,dialog,[role=dialog]")))) return;
      const field = nav.current?.querySelector<HTMLInputElement>("#desk-search input");
      if (field && !document.querySelector("dialog[open],[role=dialog][aria-modal=true]")) {
        event.preventDefault();
        field.focus();
      }
    }
    document.addEventListener("keydown", shortcut);
    return () => document.removeEventListener("keydown", shortcut);
  }, [insideApp]);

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

  return <header className="rb-home-header" data-sky={skyHeader || undefined} data-public={!insideApp || undefined} data-discover={active === "/app" || undefined}>
    <a className="rb-home-skip" href={`#${contentId}`}>Skip to content</a>
    <nav ref={nav} className="rb-home-nav" aria-label="Main navigation" onBlur={event => {
      if (!event.currentTarget.contains(event.relatedTarget as Node | null)) setExpanded(null);
    }}>
      <a className="rb-home-logo" href="/" aria-label="Rarebird home"><BrandLockup /></a>
      {insideApp && <div id="desk-search">
        {active !== "/app" && active !== "/app/stocks" && active !== "/app/crypto" && active !== "/app/markets" && <form action={MARKETS_HREF} className="desk-search-field">
          <Search size={19} aria-hidden="true" /><input name="q" maxLength={80} aria-label="Search prediction markets" placeholder="Search prediction markets" required /><kbd>/</kbd>
        </form>}
      </div>}
      {!insideApp && <div className="rb-home-nav-links">
        <a href={home ? "#openings" : "/#openings"}>{!home && <Compass size={17} aria-hidden="true" />}Signal feed</a>
        {GROUPS.filter(group => !home || group.label === "Markets").map(group => <div className="rb-home-nav-group" key={group.label}>
          <button type="button" aria-expanded={expanded === group.label} aria-controls={`${id}-${group.label}`} onClick={() => setExpanded(expanded === group.label ? null : group.label)}>{group.label}<PixelChevronDown /></button>
          <div className="rb-home-nav-popover" id={`${id}-${group.label}`} hidden={expanded !== group.label}>
            <div className="rb-home-nav-intro"><span className="rb-home-nav-kicker">{group.label}</span><strong>{group.eyebrow}</strong><p>{group.description}</p>{group.label === "Markets"
              ? <Link href="/app" prefetch={false}>Discover</Link>
              : <a href="/#prediction-engine" onClick={() => setExpanded(null)}>Meet Rarebird <ArrowRight size={15} /></a>}</div>
            <div className="rb-home-nav-options">{group.links.map(link => <a key={link.href} href={link.href} aria-current={active === link.href ? "page" : undefined} onClick={() => setExpanded(null)}><span className="rb-home-nav-link-icon"><link.icon size={20} strokeWidth={1.5} aria-hidden="true" /></span><span><strong>{link.label}</strong><small>{link.description}</small></span><PixelArrowUpRight size={14} /></a>)}</div>
          </div>
        </div>)}
        {home && <a href="#prediction-engine">How it works</a>}
        <a href={home ? "#pricing" : "/pricing"} aria-current={active === "/pricing" ? "page" : undefined}>Pricing</a>
        <a href="/docs" aria-current={active?.startsWith("/docs") ? "page" : undefined}>{!home && <BookOpen size={16} aria-hidden="true" />}Docs</a>
      </div>}
      {!insideApp && !home && <form className="rb-quick-search" role="search" action={MARKETS_HREF}>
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
      <div className="rb-home-nav-actions">
        <ThemeToggle />
        {insideApp && (active === "/app/crypto" || active === "/app/stocks"
          ? <div id="desk-asset-watchlist" />
          : <a className="desk-watch-link" href="/app#watching" aria-label="Watchlist"><Star size={16} aria-hidden="true" /><span>Watchlist</span></a>)}
        {!insideApp && <a className="rb-home-nav-open" href="/app">Open app <PixelArrowUpRight size={14} /></a>}
      </div>
      <MobileNavigation links={!insideApp ? [...WORKSPACE_LINKS, ...MOBILE_LINKS] : [{ href: "/app#signals", label: "Compare venues", description: "Review both prediction feeds side by side" }, ...MOBILE_LINKS]} variant="landing" insideApp={insideApp} active={active} showAppLink={!insideApp} />
    </nav>
    {insideApp && <nav className="rb-app-nav" aria-label="Rarebird workspace">
      <Link href="/app" prefetch={false} aria-current={active === "/app" ? "page" : undefined}><Compass size={18} />Discover</Link>
      <Link href="/app/crypto" prefetch={false} aria-current={active === "/app/crypto" ? "page" : undefined}><Bitcoin size={18} />Crypto</Link>
      <Link href="/app/stocks" prefetch={false} aria-current={active === "/app/stocks" ? "page" : undefined}><Landmark size={17} />Stocks</Link>
      <Link href={MARKETS_HREF} prefetch={false} aria-current={active === MARKETS_HREF ? "page" : undefined} aria-label="Prediction markets">
        <ChartNoAxesCombined size={17} /><span className="desk-full-label">Prediction markets</span><span className="desk-phone-label">Markets</span>
      </Link>
    </nav>}
  </header>;
}
