import { pageMetadata } from "@/lib/seo";
import DocsArticle, { DocsSection } from "@/components/site/docs-article";
import { InsetPanel, PageButton } from "@/components/site/public-page";

export const metadata = pageMetadata("/docs/data", "Coverage & Freshness | Rarebird",
  "Check where Rarebird gets headlines, how often it updates and what partial or stale coverage means for a signal.");

export default function DocsData() {
  return <DocsArticle
    eyebrow="Data guide"
    title="Coverage & freshness"
    description="Check when Rarebird last looked, how old a story is and where the gaps are."
    actions={<><PageButton href="/app">Explore signals</PageButton><PageButton href="/status" variant="secondary">Service status</PageButton></>}
  >
    <DocsSection id="how-fresh-is-latest" title="How fresh is the feed?">
      <p>Rarebird checks news sources every ten minutes. Compare the time of the last successful check with the publisher’s timestamp. A new check can pick up an older story.</p>
      <ul>
        <li><strong>Fresh</strong> means a recent check succeeded.</li>
        <li><strong>Partial</strong> means you’re seeing a selection. Sources may be missing or reports may still be waiting for review.</li>
        <li><strong>Stale</strong> means the last successful check is older than expected.</li>
        <li><strong>Unavailable</strong> means there’s no successful check to show.</li>
      </ul>
      <p id="what-does-nothing-new-mean">“Nothing new” means Rarebird found no new matches in the time it checked. Other developments may have gone unreported.</p>
    </DocsSection>
    <DocsSection id="which-companies-can-i-ask-about" title="What can I look up?">
      <p>Search by name or ticker, like Nvidia or NVDA. Check the asset name when a stock and a coin share a symbol. Some assets have a price but no recent reporting, or vice versa.</p>
      <p>The catalog includes 1,528 US-listed stocks, 502 crypto assets and 86 index, commodity, bond and ETF topics.</p>
    </DocsSection>
    <DocsSection id="where-does-the-news-come-from" title="Where do reports come from?">
      <p>Rarebird reads English-language headlines from Google News RSS and selected crypto publishers. Open the source for the full article. Some publishers require a subscription.</p>
      <p id="what-should-a-good-answer-include">Check the asset, publisher, publication time and original link. Treat posts labeled “Unverified” as leads that need confirmation.</p>
      <InsetPanel className="docs-disclosures">
        <details className="docs-disclosure" id="why-are-similar-headlines-grouped">
          <summary>How does Rarebird filter repeats?</summary>
          <p>Rarebird groups matching headlines and keeps meaningful updates separate. Several reports may still rely on a single source.</p>
          <p>The agent feed requires Jev scores of at least 0.90 for identity, 0.65 for relevance and 0.40 for materiality. Rarebird also groups reports with a duplicate score of 0.90 or higher.</p>
        </details>
        <details className="docs-disclosure" id="can-i-ask-for-older-news">
          <summary>How far back can I look?</summary>
          <p>The feed covers the past twelve hours. Once evidence expires, Rarebird can’t recover it.</p>
        </details>
        <details className="docs-disclosure" id="how-does-since-last-time-work">
          <summary>Can my agent fetch just the updates?</summary>
          <p>Yes. Your agent can save a <a href="/docs/connect#feed-cursors">feed cursor</a> for one asset and reuse it to request newly accepted reports. The cursor expires after twelve hours.</p>
        </details>
      </InsetPanel>
    </DocsSection>
  </DocsArticle>;
}
