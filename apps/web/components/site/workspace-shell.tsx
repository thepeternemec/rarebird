import type { ReactNode } from "react";
import Link from "next/link";
import { ChevronDown } from "lucide-react";
import SiteFooter from "./site-footer";
import ThemeToggle from "./theme-toggle";
import { BrandLockup } from "./brand-mark";
import { WORKSPACE_LINKS } from "@/lib/navigation";
import "./workspace-shell.css";

export default function WorkspaceShell({ active, title, description, children, terminal = false }: {
  active: "/app" | "/app/stocks" | "/app/crypto" | "/app/engine" | "/app/markets" | "/tokens";
  title?: string;
  description?: string;
  children: ReactNode;
  terminal?: boolean;
}) {
  const links = [WORKSPACE_LINKS[1], WORKSPACE_LINKS[0], WORKSPACE_LINKS[2]];
  return <div className="rb-workspace">
    <header className="rb-workspace-header">
      <a className="rb-workspace-skip" href="#workspace-content">Skip to content</a>
      <div className="rb-workspace-bar">
        <Link className="rb-workspace-wordmark" href="/" prefetch={false} aria-label="Rarebird home"><BrandLockup /></Link>
        <nav className="rb-app-nav" aria-label="Rarebird workspace">
          {links.map(link => <Link key={link.href} href={link.href} prefetch={false} aria-current={active === link.href ? "page" : undefined}>{link.label}</Link>)}
        </nav>
        <div className="rb-workspace-tools"><Link href="/docs" prefetch={false}>Docs</Link><ThemeToggle /></div>
      </div>
    </header>
    <div className={terminal ? "rb-app rb-app-terminal" : "rb-app"}>
      <main className="rb-app-main" id="workspace-content" tabIndex={-1}>
        {title && <header className="rb-app-heading">
          <h1>{title}</h1>
          {description && <p>{description}</p>}
        </header>}
        {children}
      </main>
    </div>
    {!terminal && <SiteFooter workspace />}
  </div>;
}

export function WorkspaceEvidence({ title, children }: { title: string; children: ReactNode }) {
  return <details className="rb-app-evidence">
    <summary>{title}<ChevronDown size={16} aria-hidden="true" /></summary>
    <div>{children}</div>
  </details>;
}
