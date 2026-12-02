import { redirect } from "next/navigation";
import { legacyResearchHref } from "@/lib/workspace-links";
import type { WorkspaceQuery } from "@/lib/workspace-selection";
export default async function ForecastsPage({ searchParams }: { searchParams: Promise<WorkspaceQuery> }) {
  redirect(legacyResearchHref(await searchParams) ?? "/app/crypto");
}
