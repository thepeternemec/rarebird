import { redirect } from "next/navigation";
import { legacyResearchHref, workspaceAssetHref } from "@/lib/workspace-links";
import type { WorkspaceQuery } from "@/lib/workspace-selection";

export const metadata = { title: "Market workspace | Rarebird", description: "Stock and crypto trader windows with quotes, reporting, TypeSafe judgments and source metadata together." };
export default async function AppPage({ searchParams }: { searchParams: Promise<WorkspaceQuery> }) {
  const query = await searchParams;
  if (typeof query.topic === "string" && /^b_[0-9a-f]{12}$/.test(query.topic)) redirect(workspaceAssetHref(query.topic));
  redirect(legacyResearchHref(query) ?? "/app/markets");
}
