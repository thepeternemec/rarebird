import WorkspaceShell from "@/components/site/workspace-shell";
import SignalsView from "@/components/site/signals-view";
import { pageMetadata } from "@/lib/seo";

export const metadata = pageMetadata("/app/markets", "Did the news move the odds? | Rarebird", "Compare Polymarket and Hyperliquid HIP-4 contracts side by side. Inspect prices, settlement rules, perpetual funding and related reporting.");
export const dynamic = "force-dynamic";

export default function MarketsPage() {
  return <WorkspaceShell active="/app/markets" terminal><SignalsView hyperliquidEnabled={process.env.RAREBIRD_HYPERLIQUID_UI === "true"} /></WorkspaceShell>;
}
