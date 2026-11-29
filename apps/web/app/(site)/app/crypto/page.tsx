import { redirect } from "next/navigation";
import WorkspaceShell from "@/components/site/workspace-shell";
import MarketTerminal from "@/components/site/market-terminal";
import { workspaceSelection, type WorkspaceQuery } from "@/lib/workspace-selection";
import { workspaceAssetHref, workspaceCoinHref } from "@/lib/workspace-links";
import "../../crypto/crypto.css";

export const metadata = {
  title: "Crypto workspace | Rarebird",
  description: "Explore crypto, inspect setups, follow reporting and see the evidence available to your agent in one workspace.",
  alternates: { canonical: "/app/crypto" },
};
export default async function MarketPage({ searchParams }: { searchParams: Promise<WorkspaceQuery> }) {
  const query = await searchParams;
  const selection = workspaceSelection({ ...query, market: "crypto" });
  if (selection.asset && selection.asset.asset !== "crypto") redirect(workspaceAssetHref(selection.asset.beat_id));
  
  return <WorkspaceShell active="/app/crypto"><MarketTerminal selection={selection} /></WorkspaceShell>;
}
