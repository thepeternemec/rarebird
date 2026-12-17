import type { AnchorHTMLAttributes, HTMLAttributes, ReactNode } from "react";
import HomeNavigation from "./home-navigation";
import SiteFooter from "./site-footer";
import { PixelArrowUpRight, PixelChevronDown } from "./interface-icons";
import FeatureStrip from "./feature-strip";

/** The landing page's composition primitives, shared by every public page. */
export function PublicPage({ active, children, className = "", skipTo = "main-content", footer, strip = true }: {
  active: string; children: ReactNode; className?: string; skipTo?: string; footer?: ReactNode; strip?: boolean;
}) {
  return <><HomeNavigation active={active} contentId={skipTo} />
    <main id="main-content" tabIndex={-1} className={`rb-public ${className}`} data-page-design="enterprise">{children}{strip && <FeatureStrip />}</main>
    {footer === undefined ? <SiteFooter /> : footer}</>;
}

export function PageEyebrow({ children, className = "" }: { children: ReactNode; className?: string }) {
  return <span className={`rb-page-eyebrow ${className}`}>{children}</span>;
}

export function PageHero({ eyebrow, title, description, actions, note, children, id = "page-title", className = "" }: {
  eyebrow?: ReactNode; title: ReactNode; description?: ReactNode; actions?: ReactNode; note?: ReactNode;
  children?: ReactNode; id?: string; className?: string;
}) {
  return <header className={`rb-page-hero${eyebrow ? " has-eyebrow" : ""} ${className}`} aria-labelledby={id} data-page-hero>
    <div className="rb-site-width rb-page-hero-copy" data-reveal>
      {eyebrow && <PageEyebrow>{eyebrow}</PageEyebrow>}
      <h1 id={id} tabIndex={-1}>{title}</h1>
      {description && <p className="rb-page-lede">{description}</p>}
      {actions && <div className="rb-page-actions">{actions}</div>}
      {note && <div className="rb-page-hero-note">{note}</div>}
      {children}
    </div>
  </header>;
}

export function PageButton({ children, variant = "primary", arrow = true, className = "", ...props }:
  AnchorHTMLAttributes<HTMLAnchorElement> & { variant?: "primary" | "secondary" | "text"; arrow?: boolean }) {
  return <a {...props} className={`rb-page-button rb-page-button--${variant} ${className}`}>{children}{arrow && <PixelArrowUpRight size={16} />}</a>;
}

export function PageSection({ children, className = "", ...props }: HTMLAttributes<HTMLElement>) {
  return <section {...props} className={`rb-site-width rb-page-section ${className}`}>{children}</section>;
}

export function SectionHeading({ eyebrow, title, description, align = "left", className = "", id }: {
  eyebrow?: ReactNode; title: ReactNode; description?: ReactNode; align?: "left" | "center"; className?: string; id?: string;
}) {
  return <header className={`rb-section-heading rb-section-heading--${align} ${className}`} data-reveal>
    {eyebrow && <PageEyebrow>{eyebrow}</PageEyebrow>}
    <h2 id={id}>{title}</h2>
    {description && <p>{description}</p>}
  </header>;
}

export function CardTray({ children, columns = 3, className = "", ...props }:
  HTMLAttributes<HTMLDivElement> & { columns?: 2 | 3 | 4 }) {
  return <div {...props} className={`rb-card-tray rb-card-tray--${columns} ${className}`} data-card-tray data-reveal>{children}</div>;
}

export function FeatureCard({ title, description, eyebrow, icon, href, action = "Explore", children, className = "", id }: {
  title: ReactNode; description?: ReactNode; eyebrow?: ReactNode; icon?: ReactNode; href?: string;
  action?: ReactNode; children?: ReactNode; className?: string; id?: string;
}) {
  const content = <>
    {(eyebrow || icon) && <div className="rb-feature-card-top">{icon}<span>{eyebrow}</span></div>}
    <h3>{title}</h3>{description && <p>{description}</p>}{children}
    {href && <span className="rb-feature-card-action">{action}<PixelArrowUpRight size={16} /></span>}
  </>;
  return href ? <a id={id} className={`rb-feature-card ${className}`} href={href}>{content}</a>
    : <article id={id} className={`rb-feature-card ${className}`}>{content}</article>;
}

export function InsetPanel({ children, className = "", ...props }: HTMLAttributes<HTMLDivElement>) {
  return <div {...props} className={`rb-inset-panel ${className}`} data-inset-panel>{children}</div>;
}

export function TerminalPanel({ title, action, children, className = "", ...props }:
  Omit<HTMLAttributes<HTMLDivElement>, "title"> & { title: ReactNode; action?: ReactNode }) {
  return <div {...props} className={`rb-terminal ${className}`}>
    <div className="rb-terminal-bar"><span className="rb-terminal-dots" aria-hidden="true"><i /><i /><i /></span><span>{title}</span>{action && <div className="rb-terminal-action">{action}</div>}</div>
    <div className="rb-terminal-body">{children}</div>
  </div>;
}

export function PageFAQ({ items, className = "" }: { items: { question: ReactNode; answer: ReactNode }[]; className?: string }) {
  return <div className={`rb-page-faq ${className}`}>{items.map((item, index) => <details key={index}>
    <summary>{item.question}<PixelChevronDown size={14} /></summary>
    <div className="rb-page-faq-answer">{item.answer}</div>
  </details>)}</div>;
}

export function WorkflowNode({ children, className = "" }: { children: ReactNode; className?: string }) {
  return <span className={`rb-workflow-node ${className}`} aria-hidden="true">{children}</span>;
}

export function WorkflowRibbon({ steps, label = "From question to evidence", className = "", orientation = "horizontal" }: {
  steps: { title: string; detail?: ReactNode; icon?: ReactNode }[]; label?: string; className?: string; orientation?: "horizontal" | "vertical";
}) {
  return <ol className={`rb-workflow-ribbon rb-workflow-ribbon--${orientation} ${className}`} aria-label={label} data-reveal>
    {steps.map((step, index) => <li key={step.title}>
      <WorkflowNode>{step.icon ?? String(index + 1).padStart(2, "0")}</WorkflowNode>
      <div><strong>{step.title}</strong>{step.detail && <p>{step.detail}</p>}</div>
    </li>)}
  </ol>;
}
