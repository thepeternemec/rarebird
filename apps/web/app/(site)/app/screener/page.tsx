import { redirect } from "next/navigation";
import { legacyResearchHref } from "@/lib/workspace-links";
import { STOCKS_HREF } from "@/lib/navigation";
import type { WorkspaceQuery } from "@/lib/workspace-selection";

export default async function LegacyWorkspacePage({ searchParams }: { searchParams: Promise<WorkspaceQuery> }) {
  redirect(legacyResearchHref(await searchParams) ?? STOCKS_HREF);
}
