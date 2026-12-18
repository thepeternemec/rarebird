import WorkspaceShell from "@/components/site/workspace-shell";
import SignalsView from "@/components/site/signals-view";
import { pageMetadata } from "@/lib/seo";

export const metadata = pageMetadata("/app/markets", "Did the news move the odds? | Rarebird", "Rarebird reads the news, scores the source, finds the exact Polymarket market and its resolution rule, and checks whether the odds have moved.");
export const dynamic = "force-dynamic";

export default function MarketsPage() {
  return <WorkspaceShell active="/app/markets" terminal><SignalsView hyperliquidEnabled={process.env.RAREBIRD_HYPERLIQUID_UI === "true"} /></WorkspaceShell>;
}
