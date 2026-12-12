import { PublicPage, PageHero, PageButton } from "@/components/site/public-page";
export default function MissingDiscovery() {
  return <PublicPage active=""><PageHero eyebrow="Shared discovery" title="This finding is no longer available." description="Rarebird serves shared findings within its 12-hour evidence window. This link may have expired or may be invalid. The current stock and crypto feeds remain available." actions={<><PageButton href="/app/stocks">Explore stocks</PageButton><PageButton href="/app/crypto" variant="secondary">Explore crypto</PageButton></>} /></PublicPage>;
}
