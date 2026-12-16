/** Canonical destinations shared by the site, workspace menu and footer. */
export const EVENTS_HREF = "/app";
export const STOCKS_HREF = "/app/stocks";
export const CRYPTO_HREF = "/app/crypto";
export const MARKETS_HREF = "/app/markets";
// Compatibility names used by existing entry points. Both open the unified app.
export const SCREENER_HREF = STOCKS_HREF;
export const RESEARCH_HREF = STOCKS_HREF;
export const AGENT_SETUP_HREF = "/docs/quickstart";

export const WORKSPACE_LINKS = [
  { href: STOCKS_HREF, label: "Stocks", description: "Stock prices, reporting, TypeSafe judgments and metadata in one trader window" },
  { href: CRYPTO_HREF, label: "Crypto", description: "Crypto prices, reporting, TypeSafe judgments and metadata in one trader window" },
  { href: MARKETS_HREF, label: "Markets", description: "Live Polymarket markets matched with saved news and guidance" },
] as const;

export const SITE_LINKS = [
  { href: EVENTS_HREF, label: "Open app", description: "Search a stock or coin and see its market data and intelligence together" },
  { href: "/for-agents", label: "For agents", description: "Understand the MCP and REST integration" },
  { href: "/docs", label: "Docs", description: "Connection guides, tools and API examples" },
  { href: "/pricing", label: "Pricing", description: "Early access and planned membership" },
] as const;

export const NAVIGATION_LINKS = [
  { href: "/account", label: "Your account", description: "Sign in and manage agent access" },
  ...WORKSPACE_LINKS,
  { href: AGENT_SETUP_HREF, label: "Connect your agent", description: "Add the MCP URL and test your first call" },
  ...SITE_LINKS.filter(link => link.href !== EVENTS_HREF),
  { href: "/status", label: "Service status", description: "Check service availability and recent checks" },
  { href: "/faq", label: "Help & FAQ", description: "Answers about Rarebird and its coverage" },
] as const;
