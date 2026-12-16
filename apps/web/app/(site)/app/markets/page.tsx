import WorkspaceShell from "@/components/site/workspace-shell";
import MarketsView from "@/components/site/markets-view";
import { pageMetadata } from "@/lib/seo";

export const metadata = pageMetadata("/app/markets", "Prediction Markets | Rarebird", "Live Polymarket markets matched with Rarebird's saved news and guidance.");

export default function MarketsPage() {
  return <WorkspaceShell active="/app/markets" terminal><MarketsView /></WorkspaceShell>;
}
