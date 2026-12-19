import { pageMetadata } from "@/lib/seo";
import { redirect } from "next/navigation";
import WorkspaceShell from "@/components/site/workspace-shell";
import MarketTerminal from "@/components/site/market-terminal";
import { workspaceSelection, type WorkspaceQuery } from "@/lib/workspace-selection";
import { workspaceAssetHref } from "@/lib/workspace-links";
import { hyperliquidWorkspaceSnapshot, readMemory, type HyperliquidWorkspaceSnapshot } from "@rarebird/api";

export const metadata = pageMetadata('/app/crypto', 'Crypto Market Attention & News | Rarebird', 'Explore crypto prices, market activity and relevant reporting. Read TypeSafe AI attention findings with source evidence, coverage and expiry.');
export default async function MarketPage({ searchParams }: { searchParams: Promise<WorkspaceQuery> }) {
  const query = await searchParams;
  const selection = workspaceSelection({ ...query, market: "crypto" });
  if (selection.asset && selection.asset.asset !== "crypto") redirect(workspaceAssetHref(selection.asset.beat_id));
  const now = Date.now();
  let hyperliquid: HyperliquidWorkspaceSnapshot | null = null;
  const showContracts = process.env.RAREBIRD_HYPERLIQUID_UI === "true";
  if (showContracts) {
    try { hyperliquid = hyperliquidWorkspaceSnapshot((await readMemory()).hyperliquid, now); } catch { hyperliquid = null; }
  }
  return <WorkspaceShell active="/app/crypto" terminal><MarketTerminal selection={selection} hyperliquid={hyperliquid} snapshotTime={showContracts ? now : undefined} /></WorkspaceShell>;
}
