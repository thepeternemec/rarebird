/** Canonical destinations shared by the site, workspace menu and footer. */
export const STOCKS_HREF = "/app/stocks";
export const CRYPTO_HREF = "/app/crypto";
// Compatibility names used by existing entry points. Both open the unified app.
export const SCREENER_HREF = STOCKS_HREF;
export const RESEARCH_HREF = STOCKS_HREF;
export const AGENT_SETUP_HREF = "/docs/quickstart";

export const WORKSPACE_LINKS = [
  { href: "/app/engine", label: "Engine", description: "TypeSafe headline identity and relevance judgments" },
  { href: STOCKS_HREF, label: "Stocks", description: "Stock coverage, setups, reporting and evidence in one workspace" },
  { href: CRYPTO_HREF, label: "Crypto", description: "Crypto prices, reporting and market evidence" },
] as const;

export const SITE_LINKS = [
  { href: RESEARCH_HREF, label: "Open app", description: "Explore stocks and crypto with their evidence" },
  { href: "/for-agents", label: "For agents", description: "Understand the MCP and REST integration" },
  { href: "/docs", label: "Docs", description: "Connection guides, tools and API examples" },
  { href: "/pricing", label: "Pricing", description: "Early access and planned membership" },
] as const;

export const NAVIGATION_LINKS = [
  ...WORKSPACE_LINKS,
  { href: AGENT_SETUP_HREF, label: "Connect your agent", description: "Add the MCP URL and test your first call" },
  ...SITE_LINKS.filter(link => link.href !== RESEARCH_HREF),
  { href: "/status", label: "Service status", description: "Check service availability and recent checks" },
  { href: "/faq", label: "Help & FAQ", description: "Answers about Rarebird and its coverage" },
] as const;
