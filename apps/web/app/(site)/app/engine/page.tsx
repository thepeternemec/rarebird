import { redirect } from "next/navigation";
import { legacyResearchHref } from "@/lib/workspace-links";
import type { WorkspaceQuery } from "@/lib/workspace-selection";
export const metadata = { title: "Asset intelligence | Rarebird" };
export default async function EnginePage({ searchParams }: { searchParams: Promise<WorkspaceQuery> }) {
  redirect(legacyResearchHref(await searchParams) ?? "/app/stocks");
}
