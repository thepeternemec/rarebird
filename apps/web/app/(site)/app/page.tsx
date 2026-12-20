import { redirect } from "next/navigation";
import { legacyResearchHref, workspaceAssetHref } from "@/lib/workspace-links";
import type { WorkspaceQuery } from "@/lib/workspace-selection";
import WorkspaceShell from "@/components/site/workspace-shell";
import PredictionFrontpage from "@/components/site/prediction-frontpage";
import { pageMetadata } from "@/lib/seo";

export const metadata = pageMetadata("/app", "Market attention | Rarebird",
  "Discover stock and crypto news and market moves selected with TypeSafe AI. Compare the reporting with prices and odds on Polymarket and Hyperliquid.");
export default async function AppPage({ searchParams }: { searchParams: Promise<WorkspaceQuery> }) {
  const query = await searchParams;
  if (typeof query.topic === "string" && /^b_[0-9a-f]{12}$/.test(query.topic)) redirect(workspaceAssetHref(query.topic));
  const legacy = legacyResearchHref(query);
  if (legacy) redirect(legacy);
  return <WorkspaceShell active="/app"><PredictionFrontpage /></WorkspaceShell>;
}
