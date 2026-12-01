"use client";

import { useEffect, useRef, useState, type MouseEvent } from "react";
import { usePathname } from "next/navigation";
import { ArrowUp, ChevronDown, List } from "lucide-react";

type Entry = { id: string; label: string };

function revealTarget(id: string) {
  const target = document.getElementById(id);
  let parent: HTMLElement | null = target;
  let opened = false;
  while (parent) {
    if (parent instanceof HTMLDetailsElement && !parent.open) {
      parent.open = true;
      opened = true;
    }
    parent = parent.parentElement;
  }
  return { target, opened };
}

export default function DocsContents() {
  const pathname = usePathname();
  const [headings, setHeadings] = useState<Entry[]>([]);
  const [active, setActive] = useState("");
  const disclosure = useRef<HTMLDetailsElement>(null);
  const progress = useRef<HTMLSpanElement>(null);

  useEffect(() => {
    const elements = Array.from(document.querySelectorAll<HTMLElement>("#docs-content h2"));
    const used = new Set<string>();
    const entries = elements.map((heading, index) => {
      const base = heading.id || heading.textContent?.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "") || `section-${index}`;
      let id = base;
      while (used.has(id)) id += `-${index}`;
      used.add(id);
      heading.id = id;
      return { id, label: heading.textContent ?? "" };
    });
    setHeadings(entries);
    if (disclosure.current) disclosure.current.open = false;
    let frame = 0;
    const update = () => {
      frame = 0;
      let current = entries[0]?.id ?? "";
      for (const heading of elements) {
        if (heading.getBoundingClientRect().top <= 190) current = heading.id;
        else break;
      }
      setActive(current);
      const distance = document.documentElement.scrollHeight - window.innerHeight;
      const amount = distance > 0 ? Math.min(1, Math.max(0, window.scrollY / distance)) : 0;
      if (progress.current) progress.current.style.transform = `scaleX(${amount})`;
    };
    const schedule = () => { if (!frame) frame = requestAnimationFrame(update); };
    const revealHash = () => {
      let id = "";
      try { id = decodeURIComponent(window.location.hash.slice(1)); } catch { return; }
      if (id) {
        const { target, opened } = revealTarget(id);
        if (opened) target?.scrollIntoView({ behavior: "instant" });
      }
      schedule();
    };
    revealHash();
    window.addEventListener("scroll", schedule, { passive: true });
    window.addEventListener("resize", schedule);
    window.addEventListener("hashchange", revealHash);
    return () => {
      window.removeEventListener("scroll", schedule);
      window.removeEventListener("resize", schedule);
      window.removeEventListener("hashchange", revealHash);
      if (frame) cancelAnimationFrame(frame);
    };
  }, [pathname]);

  function navigate(event: MouseEvent<HTMLAnchorElement>, heading: Entry) {
    if (event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
    event.preventDefault();
    // Close before measuring: the expanded mobile index changes the target position.
    if (disclosure.current) disclosure.current.open = false;
    const { target } = revealTarget(heading.id);
    if (!target) return;
    target.tabIndex = -1;
    target.focus({ preventScroll: true });
    target.scrollIntoView({ behavior: window.matchMedia("(prefers-reduced-motion: reduce)").matches ? "instant" : "smooth" });
    window.history.pushState(window.history.state, "", `#${heading.id}`);
    setActive(heading.id);
  }

  return <>
    <span ref={progress} className="docs-reading-progress" aria-hidden="true" />
    <aside className="docs-contents">
      <nav className="docs-desktop-index" aria-label="On this page">
        <span className="docs-rail-label"><List size={14} aria-hidden="true" /> On this page</span>
        {headings.map(heading => <a key={heading.id} href={`#${heading.id}`} aria-current={active === heading.id ? "location" : undefined} onClick={event => navigate(event, heading)}>{heading.label}</a>)}
      </nav>
      <a className="docs-back-top" href="#docs-content"><ArrowUp size={14} aria-hidden="true" /> Back to top</a>
      <details className="docs-mobile-index" ref={disclosure} onKeyDown={event => {
        if (event.key === "Escape" && disclosure.current?.open) {
          disclosure.current.open = false;
          disclosure.current.querySelector("summary")?.focus();
        }
      }}>
        <summary><List size={16} aria-hidden="true" /><span>On this page</span><ChevronDown size={16} aria-hidden="true" /></summary>
        <nav aria-label="Sections on this page">
          {headings.map(heading => <a key={heading.id} href={`#${heading.id}`} aria-current={active === heading.id ? "location" : undefined} onClick={event => navigate(event, heading)}>{heading.label}</a>)}
        </nav>
      </details>
    </aside>
  </>;
}
