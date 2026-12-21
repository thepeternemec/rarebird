"use client";

import { useEffect, useId, useRef, useState } from "react";
import { ArrowRight, Menu, X } from "lucide-react";
import { BrandLockup } from "./brand-mark";
import ThemeToggle from "./theme-toggle";
import { EVENTS_HREF, VENUE_LINKS } from "@/lib/navigation";

type NavigationLink = { href: string; label: string; description: string };

/** Native modality plus a Tab boundary loop keep the mobile menu self-contained. */
export default function MobileNavigation({ links, active, variant = "site", showAppLink = true, insideApp = false }: {
  links: readonly NavigationLink[];
  active?: string;
  variant?: "site" | "workspace" | "landing";
  showAppLink?: boolean;
  insideApp?: boolean;
}) {
  const [open, setOpen] = useState(false);
  const dialog = useRef<HTMLDialogElement>(null);
  const trigger = useRef<HTMLButtonElement>(null);
  const id = useId();
  const workspace = variant === "workspace";

  useEffect(() => {
    const panel = dialog.current;
    if (!open || !panel) return;
    const desktop = window.matchMedia("(min-width: 901px)");
    const hideOnDesktop = !workspace && !insideApp;
    if (hideOnDesktop && desktop.matches) { setOpen(false); return; }
    const previousOverflow = document.body.style.overflow;
    panel.showModal();
    document.body.style.overflow = "hidden";
    // showModal makes the page inert, but some browsers still Tab into their
    // chrome after the final control. Wrap both boundaries before that happens.
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key !== "Tab" || event.altKey || event.ctrlKey || event.metaKey) return;
      const controls = Array.from(panel.querySelectorAll<HTMLElement>("a[href], button, input, select, textarea, [tabindex]"))
        .filter(element => element.tabIndex >= 0 && !element.matches(":disabled")
          && !element.closest("[hidden], [inert]") && element.getClientRects().length > 0
          && getComputedStyle(element).visibility !== "hidden");
      const first = controls[0];
      const last = controls[controls.length - 1];
      const focused = document.activeElement;
      if (!first || !last) {
        event.preventDefault();
        panel.focus();
      } else if (event.shiftKey && (focused === first || focused === panel || !panel.contains(focused))) {
        event.preventDefault();
        last.focus();
      } else if (!event.shiftKey && (focused === last || focused === panel || !panel.contains(focused))) {
        event.preventDefault();
        first.focus();
      }
    };
    const onResize = () => { if (hideOnDesktop && desktop.matches) setOpen(false); };
    panel.addEventListener("keydown", onKeyDown);
    desktop.addEventListener("change", onResize);
    return () => {
      panel.removeEventListener("keydown", onKeyDown);
      desktop.removeEventListener("change", onResize);
      document.body.style.overflow = previousOverflow;
      panel.close();
      if (!hideOnDesktop || !desktop.matches) trigger.current?.focus({ preventScroll: true });
    };
  }, [open, workspace, insideApp]);

  return (
    <>
      <button ref={trigger} type="button" className={workspace ? "rb-app-more-toggle" : "nav-menu-toggle"}
        aria-label={workspace ? "Open workspace menu" : "Open navigation menu"} aria-haspopup="dialog" aria-expanded={open} aria-controls={id}
        onClick={() => setOpen(true)}><Menu size={20} aria-hidden="true" />{workspace && <span>Menu</span>}</button>
      <dialog ref={dialog} id={id} className="mobile-nav-dialog" aria-labelledby={id + "-title"} data-lenis-prevent onCancel={() => setOpen(false)} onClose={() => setOpen(false)} onClick={event => { if (event.target === event.currentTarget) setOpen(false); }}>
        <div className="mobile-nav-panel">
          <div className="mobile-nav-heading">
            <a className="nav-logo" href="/" aria-label="Rarebird home" onClick={() => setOpen(false)}>
              <BrandLockup />
            </a>
            <h2 id={id + "-title"} className="mobile-nav-title">{workspace ? "Workspace navigation" : "Navigation"}</h2>
            <button type="button" className="nav-menu-close" aria-label="Close navigation menu" onClick={() => setOpen(false)} autoFocus><X size={20} aria-hidden="true" /></button>
          </div>
          <nav className="mobile-nav-links" aria-label="Mobile navigation">
            {variant === "landing" && <div className="mobile-nav-venues" role="group" aria-label="Prediction venues">
              {VENUE_LINKS.map(({ href, label }) => <a key={href} href={href} onClick={() => setOpen(false)}>{label}</a>)}
            </div>}
            {links.map(link => (
              <a key={link.href} href={link.href} aria-current={active === link.href ? "page" : undefined} onClick={() => setOpen(false)}>
                <span><strong>{link.label}</strong><span>{link.description}</span></span><ArrowRight size={16} aria-hidden="true" />
              </a>
            ))}
          </nav>
          <div className="mobile-nav-bottom">
            {!workspace && showAppLink && <a className="mobile-nav-primary" href={EVENTS_HREF} onClick={() => setOpen(false)}>Open app<ArrowRight size={16} aria-hidden="true" /></a>}
            <div className="mobile-nav-appearance"><span>Appearance</span><ThemeToggle /></div>
          </div>
        </div>
      </dialog>
    </>
  );
}
