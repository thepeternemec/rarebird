import { pageMetadata } from "@/lib/seo";
import { CardTray, FeatureCard, PageButton, PageHero, PageSection, PublicPage, SectionHeading } from "@/components/site/public-page";
export const metadata = pageMetadata('/market-checks', 'Market Activity & Evidence Checks | Rarebird', 'How Rarebird compares measured stock and crypto activity with relevant reporting, explicit time windows, source timestamps and coverage limitations.');
export default function MarketChecks() {
  return <PublicPage active="/market-checks">
    <PageHero eyebrow="Market activity + reporting" title={<>A reason to look.<br /><span>The context to understand.</span></>}
      description="A material report can deserve attention before a measured price move. An unusual move can deserve investigation even when its cause is unknown."
      actions={<><PageButton href="/app/stocks">Explore stocks</PageButton><PageButton href="/app/crypto" variant="secondary">Explore crypto</PageButton></>}
      note="Attention prioritizes investigation. It does not forecast a return." />
    <PageSection aria-labelledby="checks-title"><SectionHeading id="checks-title" eyebrow="Three useful questions" title="Read the evidence together." />
      <CardTray columns={3}>
        <FeatureCard eyebrow="01 / Reporting" title="What changed?" description="Check exact asset identity, the reported development, novelty and materiality. Original publisher links and timestamps stay attached." />
        <FeatureCard eyebrow="02 / Measurement" title="What did the price do?" description="Use actual saved observations, with the short-term window explicitly labeled. Crypto includes 24-hour context; stocks compare with the prior close." />
        <FeatureCard eyebrow="03 / Uncertainty" title="What is missing?" description="A delayed quote, incomplete source coverage or unscored report stays explicit. Nearby news and movement do not establish cause, and quiet prices do not prove news is unpriced." />
      </CardTray>
    </PageSection>
    <PageSection><SectionHeading title="Known limits. Clear timestamps." description="Alpaca stock snapshots and CoinGecko crypto measurements are collected in a bounded ten-minute batch. The runtime keeps twelve hours of evidence and does not fabricate historical volatility, relative-volume or order-book baselines." /><PageButton href="/docs/intelligence" variant="secondary">Read the evidence guide</PageButton></PageSection>
  </PublicPage>;
}
