import type { ReactNode } from "react";
import Link from "next/link";
import { ChevronDown } from "lucide-react";
import SiteFooter from "./site-footer";
import HomeNavigation from "./home-navigation";
import { WORKSPACE_LINKS } from "@/lib/navigation";
import FeatureStrip from "./feature-strip";
import "./workspace-shell.css";

export default function WorkspaceShell({ active, title, description, children, terminal = false }: {
  active: "/app" | "/app/stocks" | "/app/crypto" | "/app/engine" | "/app/markets" | "/tokens";
  title?: string;
  description?: string;
  children: ReactNode;
  terminal?: boolean;
}) {
  return <>
    <HomeNavigation active={active} contentId="workspace-content" insideApp={active !== "/tokens"} />
    <div className={terminal ? "rb-app rb-app-terminal" : "rb-app"}>
      <main className="rb-app-main" id="workspace-content" tabIndex={-1}>
        <nav className="rb-app-nav" aria-label="Rarebird workspace">
          {WORKSPACE_LINKS.map(link => <Link key={link.href} href={link.href} prefetch={false} aria-current={active === link.href ? "page" : undefined}>{link.label}</Link>)}
        </nav>
        {title && <header className="rb-app-heading">
          <h1>{title}</h1>
          {description && <p>{description}</p>}
        </header>}
        {children}
        <FeatureStrip className="rb-feature-strip-app" />
      </main>
    </div>
    {!terminal && <SiteFooter workspace />}
  </>;
}

export function WorkspaceEvidence({ title, children }: { title: string; children: ReactNode }) {
  return <details className="rb-app-evidence">
    <summary>{title}<ChevronDown size={16} aria-hidden="true" /></summary>
    <div>{children}</div>
  </details>;
}
