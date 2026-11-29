import { redirect } from "next/navigation";
import WorkspaceShell from "@/components/site/workspace-shell";
import MarketTerminal from "@/components/site/market-terminal";
import { workspaceSelection, type WorkspaceQuery } from "@/lib/workspace-selection";
import { workspaceAssetHref, workspaceCoinHref } from "@/lib/workspace-links";
import "../../crypto/crypto.css";

export const metadata = {
  title: "Stocks workspace | Rarebird",
  description: "Explore stocks, inspect setups, follow reporting and see the evidence available to your agent in one workspace.",
  alternates: { canonical: "/app/stocks" },
};
export default async function MarketPage({ searchParams }: { searchParams: Promise<WorkspaceQuery> }) {
  const query = await searchParams;
  const selection = workspaceSelection({ ...query, market: "equity" });
  if (selection.asset && selection.asset.asset !== "equity") redirect(workspaceAssetHref(selection.asset.beat_id));
  if (selection.coinId) redirect(workspaceCoinHref(selection.coinId));
  return <WorkspaceShell active="/app/stocks"><MarketTerminal selection={selection} /></WorkspaceShell>;
}
