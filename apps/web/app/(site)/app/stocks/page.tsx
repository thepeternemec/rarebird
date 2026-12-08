import { pageMetadata } from "@/lib/seo";
import { redirect } from "next/navigation";
import WorkspaceShell from "@/components/site/workspace-shell";
import MarketTerminal from "@/components/site/market-terminal";
import { workspaceSelection, type WorkspaceQuery } from "@/lib/workspace-selection";
import { workspaceAssetHref, workspaceCoinHref } from "@/lib/workspace-links";

export const metadata = pageMetadata('/app/stocks', 'Stock Market Attention & News | Rarebird', 'Explore stock prices, unusual market activity and relevant news. Inspect TypeSafe AI attention findings with original sources, coverage and expiry.');
export default async function MarketPage({ searchParams }: { searchParams: Promise<WorkspaceQuery> }) {
  const query = await searchParams;
  const selection = workspaceSelection({ ...query, market: "equity" });
  if (selection.asset && selection.asset.asset !== "equity") redirect(workspaceAssetHref(selection.asset.beat_id));
  if (selection.coinId) redirect(workspaceCoinHref(selection.coinId));
  return <WorkspaceShell active="/app/stocks" terminal><MarketTerminal selection={selection} /></WorkspaceShell>;
}
