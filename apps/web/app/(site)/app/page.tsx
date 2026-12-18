import { redirect } from "next/navigation";
import { legacyResearchHref, workspaceAssetHref } from "@/lib/workspace-links";
import type { WorkspaceQuery } from "@/lib/workspace-selection";
import WorkspaceShell from "@/components/site/workspace-shell";
import PredictionFrontpage from "@/components/site/prediction-frontpage";
import { pageMetadata } from "@/lib/seo";

export const metadata = pageMetadata("/app", "The Prediction Engine | Rarebird",
  "One live feed across stocks, crypto, Polymarket and Hyperliquid. Jev grades the evidence, GPT-6.3 Astra opens a falsifiable prediction brief.");
export default async function AppPage({ searchParams }: { searchParams: Promise<WorkspaceQuery> }) {
  const query = await searchParams;
  if (typeof query.topic === "string" && /^b_[0-9a-f]{12}$/.test(query.topic)) redirect(workspaceAssetHref(query.topic));
  const legacy = legacyResearchHref(query);
  if (legacy) redirect(legacy);
  return <WorkspaceShell active="/app"><PredictionFrontpage variant="app" /></WorkspaceShell>;
}
