import { pageMetadata } from "@/lib/seo";
import {
  CardTray,
  FeatureCard,
  InsetPanel,
  PageButton,
  PageEyebrow,
  PageHero,
  PageSection,
  PublicPage,
  SectionHeading,
} from "@/components/site/public-page";
import "../product-features.css";

export const metadata = pageMetadata('/market-checks', 'Market Anomaly Detection & Timing Checks | Rarebird', 'Learn how Rarebird’s measured market pilot checks unusual moves, participation and timing, with explicit data limits and evidence for AI agents.');
const CHECKS = [
  ["01", "Is the move unusual?", "Compare the asset with its market baseline, rather than treating every price change as a signal."],
  ["02", "Is there support?", "Check traded volume, spread and available liquidity before treating a move as confirmed."],
  ["03", "Is the timing useful?", "Look for a move that is developing, already extended or fading. Missing or stale data can hold a review."],
];

export default function MarketChecks() {
  return <PublicPage active="/market-checks" className="rb-market-checks-page">
    <PageHero
      eyebrow="Timing / Six-asset pilot"
      title={<>A headline is a clue.<br /><span>Check the move.</span></>}
      description="Rarebird looks at market behavior alongside the reporting. Your agent gets a reason to investigate—and a reason to wait."
      actions={<PageButton href="/app/research?beat=b_bb964843350e#evidence">Inspect a real signal</PageButton>}
      note="An unusual move is a question to investigate, not proof of a cause."
    />

    <PageSection aria-labelledby="market-comparison-title">
      <SectionHeading eyebrow="The comparison" id="market-comparison-title" title={<>Moving with the market.<br />Or moving differently?</>} align="center" />
      <InsetPanel className="rb-market-comparison-frame">
        <figure className="rb-market-comparison">
          <figcaption><PageEyebrow>The comparison</PageEyebrow><span>Illustration · not live prices</span></figcaption>
          <svg viewBox="0 0 480 250" role="img" aria-label="Illustration of an asset diverging from a comparison market">
            <path className="rb-market-chart-grid" d="M20 60H460 M20 120H460 M20 180H460" />
            <path className="rb-market-comparison-line" d="M20 180L60 170L100 177L140 156L180 162L220 147L260 150L300 136L340 140L380 125L420 130L460 116" />
            <path className="rb-market-asset-line" d="M20 183L60 169L100 175L140 154L180 158L220 139L260 145L300 102L340 113L380 67L420 78L460 35" />
            <circle cx="460" cy="35" r="5" className="rb-market-chart-dot" />
          </svg>
          <div className="rb-market-chart-legend"><span>— Asset move</span><span>– – Market comparison</span></div>
          <p>The question: is the asset moving differently from its market?</p>
        </figure>
      </InsetPanel>
    </PageSection>

    <PageSection aria-labelledby="checks-title">
      <SectionHeading eyebrow="Delta / Confirmation / Timing" id="checks-title" title={<>Three checks.<br />A better question.</>} />
      <CardTray columns={3}>
        {CHECKS.map(([number, title, description]) => <FeatureCard key={number} eyebrow={number} title={title} description={description} />)}
      </CardTray>
    </PageSection>

    <PageSection className="rb-market-reading-layout" aria-labelledby="market-data-title">
      <div>
        <SectionHeading
          eyebrow="The data behind it"
          id="market-data-title"
          title={<>Know what<br />you’re looking at.</>}
          description="The measured pilot covers NVIDIA, Apple, Microsoft, Alphabet, Bitcoin and Ethereum. Stock measurements use identified Kraken xStock markets; Bitcoin and Ethereum use spot markets on the same venue."
        />
        <p className="rb-market-reading-copy">These are venue observations, not a consolidated stock-exchange price feed. The asset inspector shows the sources, measurement times and holds.</p>
        <PageButton href="/docs/intelligence" variant="text">Read the measurement guide</PageButton>
      </div>
      <InsetPanel className="rb-market-hold-panel">
        <PageEyebrow>A signal can wait</PageEyebrow>
        <h3>No fresh data?<br />No forced conclusion.</h3>
        <p>Old prices, thin markets or an incomplete baseline can block a review alert. An unusual move alone does not establish its cause or predict a return.</p>
        <PageButton href="/app/research?beat=b_bb964843350e#evidence" variant="text">Open the asset inspector</PageButton>
      </InsetPanel>
    </PageSection>
  </PublicPage>;
}
