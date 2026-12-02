import { SEED_BEATS } from "@rarebird/contracts";
import WorkspaceShell from "@/components/site/workspace-shell";
import AssetEngine from "@/components/site/asset-engine";
import type { LookupAsset } from "@/components/site/landing-lookup-data";

export const metadata = { title: "Asset engine | Rarebird", description: "Inspect TypeSafe headline-to-asset matching and relevance, with sources and adjustable review thresholds." };
export default async function AssetEnginePage({ searchParams }: { searchParams: Promise<{ beat?: string }> }) {
  const { beat } = await searchParams;
  const view = (ticker: string, asset: string): LookupAsset => {
    const item = SEED_BEATS.find(item => item.ticker === ticker && (item.asset ?? "equity") === asset)!;
    return { beat_id: item.beat_id, ticker: item.ticker, label: item.label, asset };
  };
  const starters = [view("AAPL", "equity"), view("BTC", "crypto")];
  const selected = beat ? SEED_BEATS.find(item => item.beat_id === beat) : undefined;
  const initialAsset = selected ? { beat_id: selected.beat_id, ticker: selected.ticker, label: selected.label, asset: selected.asset ?? "equity" } : starters[0]!;
  return <WorkspaceShell active="/app/engine"><AssetEngine key={initialAsset.beat_id} initialAsset={initialAsset} starters={starters} invalidSelection={Boolean(beat && !selected)} /></WorkspaceShell>;
}
