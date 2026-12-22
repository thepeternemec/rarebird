import { pageMetadata } from "@/lib/seo";
import CopyButton from "@/components/site/copy-button";
import DocsArticle, { DocsSection } from "@/components/site/docs-article";
import { InsetPanel, PageButton, TerminalPanel } from "@/components/site/public-page";

export const metadata = pageMetadata("/docs/intelligence", "How to Read a Rarebird Signal",
  "Understand early signals, price watches and TypeSafe AI scores. Compare the story with market odds and check the evidence.");
const REQUEST = 'curl -s "https://www.rarebird.network/api/v3/asset?asset=b_bb964843350e"';

export default function IntelligenceDocs() {
  return <DocsArticle eyebrow="Signal guide" title="How to read a signal"
    description="Find out what changed, how the market reacted and what still needs confirmation."
    actions={<><PageButton href="/app">Explore signals</PageButton><PageButton href="/docs/data" variant="secondary">Coverage</PageButton></>}>
    <DocsSection id="agent-value" title="What do the labels mean?">
      <ul>
        <li><strong>Developing</strong> marks a fresh report. A <strong>Follow-up</strong> adds to an existing story.</li>
        <li><strong>Price watch</strong> means the sampled prices stayed in a narrow range around the report. The odds still need checking.</li>
        <li><strong>Early signal</strong> means both the sampled crypto prices and related market odds stayed quiet. Moves between readings can go unseen.</li>
        <li><strong>News + move</strong> pairs a story with a price change. Their timing alone can’t tell you what caused the move.</li>
      </ul>
    </DocsSection>
    <DocsSection id="read-the-view" title="Scores and odds">
      <p>Jev by TypeSafe AI checks which asset a report is about, how closely it relates to that asset and whether it adds important information.</p>
      <InsetPanel className="docs-callout">
        <p>For example, <strong>90/100 relevance</strong> means a story closely matches the asset. A <strong>60¢ Yes</strong> quote shows how the market priced the outcome at that moment. Neither number guarantees a result.</p>
      </InsetPanel>
      <p>Rarebird uses attention scores to rank signals for review. Check the source, time and size of the move before drawing a conclusion.</p>
    </DocsSection>
    <DocsSection id="useful-evidence" title="What would settle the market?">
      <p>Read the contract’s rules on the venue. Check the deadline, time zone and the source that decides the outcome. A report can be relevant yet leave the exact question open.</p>
      <p>If a signal links to an unverified post, look for confirmation from the organization involved. Several publishers may repeat the same claim.</p>
    </DocsSection>
    <DocsSection id="agent-response" title="What to ask next">
      <p>Open an AI brief for a closer look, or ask your <a href="/docs/quickstart">connected assistant</a> “What changed for Bitcoin, which sources support it and what remains uncertain?”</p>
      <InsetPanel className="docs-disclosures">
        <details className="docs-disclosure">
          <summary>Developer example</summary>
          <p>Use <code>rarebird_asset</code> or the request below to retrieve one saved overview. See the <a href="/docs/connect#choose-a-tool">tool reference</a> for search, attention, research and feed requests.</p>
          <TerminalPanel className="docs-code" title="REST · saved asset overview" action={<CopyButton text={REQUEST} label="Copy request" />}><pre tabIndex={0} aria-label="Asset overview REST request"><code>{REQUEST}</code></pre></TerminalPanel>
        </details>
      </InsetPanel>
    </DocsSection>
  </DocsArticle>;
}
