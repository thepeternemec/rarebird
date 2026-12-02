import { redirect } from "next/navigation";
import { legacyResearchHref } from "@/lib/workspace-links";
import type { WorkspaceQuery } from "@/lib/workspace-selection";
import WorkspaceShell from "@/components/site/workspace-shell";
import EventFlow from "@/components/site/event-flow";

export const metadata = { title: "Events | Rarebird", description: "Follow connected events across market topics. Original sources, TypeSafe mapping probabilities, duplicate relationships and processing coverage." };

export default async function EventsPage({ searchParams }: { searchParams: Promise<WorkspaceQuery> }) {
  const query = await searchParams;
  const legacy = legacyResearchHref(query);
  if (legacy) redirect(legacy);
  const topic = typeof query.topic === "string" ? query.topic : "";
  return <WorkspaceShell active="/app"><EventFlow key={topic} initialBeat={topic} /></WorkspaceShell>;
}
