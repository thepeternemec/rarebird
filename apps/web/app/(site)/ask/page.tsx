import { permanentRedirect } from "next/navigation";
import { tickerWorkspaceHref, type WorkspaceQuery } from "@/lib/workspace-selection";
import { legacyResearchHref } from "@/lib/workspace-links";

export default async function AskPage({ searchParams }: { searchParams: Promise<WorkspaceQuery> }) {
  const query = await searchParams;
  const hasTickerScope = [query.ticker, query.beat_id].some(value => typeof value === "string" && value.trim());
  const href = hasTickerScope ? tickerWorkspaceHref(query) : legacyResearchHref(query) ?? tickerWorkspaceHref(query);
  permanentRedirect(href + "#market-attention");
}
