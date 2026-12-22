"use client";

import { useId, useRef, useState } from "react";
import { usePathname } from "next/navigation";
import Link from "next/link";
import { ArrowUpRight, BookOpen, ChevronDown, Code2, Clock3, CircleHelp, Mail, MessageSquare, Plug, Radio } from "lucide-react";
import { DOC_PAGES } from "./docs-links";

const ICONS = {
  "/docs": BookOpen,
  "/docs/intelligence": Radio,
  "/docs/data": Clock3,
  "/docs/quickstart": Plug,
  "/docs/try": MessageSquare,
  "/docs/connect": Code2,
};

const LINKS = DOC_PAGES.map(page => ({ ...page, icon: ICONS[page.href] }));
const GROUPS = [
  { title: "Using Rarebird", links: [
    ...LINKS.filter(page => page.group === "Using Rarebird"),
    { href: "/faq", label: "Common questions", icon: CircleHelp },
  ] },
  { title: "Developers", links: LINKS.filter(page => page.group === "Developers") },
];

export default function DocsSide() {
  const pathname = usePathname();
  const [open, setOpen] = useState(false);
  const trigger = useRef<HTMLButtonElement>(null);
  const id = useId();
  const current = GROUPS.flatMap(group => group.links).find(link => link.href === pathname)?.label ?? "Documentation";

  return <aside className="docs-navigation" data-open={open} onKeyDown={event => {
    if (event.key === "Escape" && open && window.matchMedia("(max-width: 850px)").matches) {
      setOpen(false);
      trigger.current?.focus();
    }
  }}>
    <button className="docs-nav-toggle" type="button" ref={trigger} aria-expanded={open} aria-controls={id} onClick={() => setOpen(value => !value)}>
      <BookOpen size={18} aria-hidden="true" />
      <span>Docs</span><strong>{current}</strong>
      <ChevronDown size={16} aria-hidden="true" />
    </button>
    <div className="docs-nav-panel" id={id} data-lenis-prevent>
      <nav className="docs-nav-groups" aria-label="Documentation">
        {GROUPS.map(group => <section key={group.title} aria-labelledby={`${id}-${group.title.replaceAll(" ", "-")}`}>
          <h2 id={`${id}-${group.title.replaceAll(" ", "-")}`}>{group.title}</h2>
          <ul>{group.links.map(({ href, label, icon: Icon }) => <li key={href}>
            <Link className="docs-nav-link" href={href.startsWith("/docs") ? `${href}#docs-reader` : href} prefetch={false} aria-current={pathname === href ? "page" : undefined} onClick={() => setOpen(false)}>
              <Icon size={16} strokeWidth={1.6} aria-hidden="true" />
              <span>{label}</span>
            </Link>
          </li>)}</ul>
        </section>)}
      </nav>
      <a className="docs-nav-contact" href="mailto:hello@rarebird.network"><Mail size={15} aria-hidden="true" /><span>Contact support</span><ArrowUpRight size={12} aria-hidden="true" /></a>
    </div>
    <noscript><style>{".docs-navigation .docs-nav-panel { display: block; } .docs-navigation .docs-nav-toggle { display: none; }"}</style></noscript>
  </aside>;
}
