import type { ReactNode } from "react";
import HomeNavigation from "./home-navigation";
import { ChevronDown } from "lucide-react";
import FlightSky from "./flight-sky";
import SiteFooter from "./site-footer";
import "./workspace-shell.css";
import "./desk-shell.css";

export default function WorkspaceShell({ active, title, description, children, terminal = false }: {
  active: "/app" | "/app/stocks" | "/app/crypto" | "/app/engine" | "/app/markets" | "/tokens";
  title?: string;
  description?: string;
  children: ReactNode;
  terminal?: boolean;
}) {
  return <div className="rb-workspace">
    <HomeNavigation active={active} contentId="workspace-content" insideApp />
    {terminal && <div className="workspace-band">
      <FlightSky variant="bar" />
      <span>{active === "/app/markets" ? "Prediction markets" : active === "/app/crypto" ? "Crypto signals" : "Stock signals"}</span>
    </div>}
    <div className={terminal ? "rb-app rb-app-terminal" : "rb-app"}>
      <main className="rb-app-main" id="workspace-content" tabIndex={-1}>
        {title && <header className="rb-app-heading">
          <h1>{title}</h1>
          {description && <p>{description}</p>}
        </header>}
        {children}
      </main>
    </div>
    <SiteFooter active={active} />
  </div>;
}

export function WorkspaceEvidence({ title, children }: { title: string; children: ReactNode }) {
  return <details className="rb-app-evidence">
    <summary>{title}<ChevronDown size={16} aria-hidden="true" /></summary>
    <div>{children}</div>
  </details>;
}
