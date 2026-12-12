import { pageMetadata } from "@/lib/seo";
import DocsArticle, { DocsSection, DocsTable } from "@/components/site/docs-article";
import { InsetPanel, PageButton } from "@/components/site/public-page";

export const metadata = pageMetadata('/docs/data', 'Financial News Coverage & Evidence Quality | Rarebird', 'Understand Rarebird’s stock and crypto news coverage, relevance filtering, source links, timestamps and limits before using the evidence in an AI agent.');

export default function DocsData() {
  return <DocsArticle
    eyebrow="Coverage & freshness"
    title="Understand the news."
    description="A useful news answer should tell you what was reported, who reported it, and how recent the information is. Here is what Rarebird gives your agent."
    actions={<><PageButton href="/docs/try">Try a live question</PageButton><PageButton href="/docs/quickstart" variant="secondary">Connect your agent</PageButton></>}
  >
    <DocsSection id="which-companies-can-i-ask-about" title="Which companies can I ask about?">
      <p>
        The identity catalog includes 1,528 US-listed equities, 502 crypto assets, and 86 index, commodity, bond and ETF topics. Catalog membership is not a guarantee of prices or scored reporting. Search by
        company name or ticker. A ticker is a short market symbol, such as NVDA for Nvidia.
      </p>
      <p>
        A “topic” or “beat” means one supported stock or crypto asset. Some names and tickers
        overlap, so your agent should confirm it found the right asset. If there is no match,
        it should say the company is not covered. General news search and broader coverage are in development.
      </p>
      <p><a href="/docs/try">Search the live catalog for free</a> to see whether your asset is supported and what coverage is available.</p>
    </DocsSection>

    <DocsSection id="where-does-the-news-come-from" title="Where does the news come from?">
      <p>
        Rarebird collects English-language headline metadata through Google News RSS and selected crypto publishers. Each item
        carries a headline, publisher, publication time and a link that leads to the reporting.
        Current links may redirect through Google News.
      </p>
      <p>
        Rarebird does not include the full article. Your assistant can explain the headlines it
        receives, but it should not claim to have read the complete reporting. Open the sources
        for detail; publisher subscriptions may apply.
      </p>
    </DocsSection>

    <DocsSection id="how-fresh-is-latest" title="How fresh is “latest”?">
      <p>
        Source checks are scheduled every ten minutes. A check may be delayed or fail, and
        some companies receive little coverage. Rarebird reports the time of the last successful
        check alongside the news. This is different from the time a publisher released an article.
      </p>
      <DocsTable label="News freshness states">
        <table>
          <thead><tr><th>Status</th><th>What it means for your answer</th></tr></thead>
          <tbody>
            <tr><td>Fresh</td><td>A source check succeeded recently. The headlines themselves may be older.</td></tr>
            <tr><td>Partial</td><td>Only bounded sources and completed accepted judgments are available. Missing or pending evidence is not a quiet-market claim.</td></tr>
            <tr><td>Stale</td><td>The last successful check is older than expected. Treat the coverage as potentially out of date.</td></tr>
            <tr><td>Unavailable</td><td>No successful coverage check is available. The agent should explain the gap.</td></tr>
          </tbody>
        </table>
      </DocsTable>
    </DocsSection>

    <DocsSection id="what-does-nothing-new-mean" title="What does “nothing new” mean?">
      <p>
        It means no new items were found in the window checked. It does not prove that nothing
        happened. Your agent should distinguish quiet coverage from a delayed or unavailable source.
      </p>
    </DocsSection>

    <DocsSection id="how-does-since-last-time-work" title="How does “since last time” work?">
      <p>
        Think of it as a bookmark. After reading the news, your agent can save where it stopped.
        On the next check, Rarebird uses that bookmark to return newly scored, accepted evidence. Developers
        call the bookmark a <code>cursor</code>; you do not need to handle it yourself.
      </p>
      <p>
        The bookmark belongs to one asset and expires after twelve hours. If your assistant loses
        it, switches to another chat without saved context, or waits too long, it needs a new
        starting point. It should tell you when it cannot reconstruct the full gap.
      </p>
    </DocsSection>

    <DocsSection id="why-are-similar-headlines-grouped" title="Why are repeated reports omitted?">
      <p>The accepted feed requires saved Jev identity ≥0.90, relevance ≥0.65 and materiality ≥0.40. Unknown required scores, rejected matches and low-materiality reports stay out of default user results. The same feed tool handles the first read and later changes.</p>
      <p>Identical normalized headlines and saved duplicate judgments ≥0.90 use one accepted source representative. A substantive update about the same event can remain separate. Uncompared reporting can still repeat; source counts do not prove independent verification.</p>
      <p>Original headlines, source links, timestamps and saved judgments stay attached. Complete retained candidates and original judgments remain available separately for diagnostics. Nothing is deleted or rescored by a public read.</p>
    </DocsSection>

    <DocsSection id="can-i-ask-for-older-news" title="Can I ask for older news?">
      <p>
        Only the rolling twelve-hour evidence window is available. Older accepted items within that window can be paged with the feed’s history cursor. Expired evidence cannot be reconstructed, even if a collector stops; this service does not maintain a historical archive.
      </p>
    </DocsSection>

    <DocsSection id="what-should-a-good-answer-include" title="What should a good answer include?">
      <InsetPanel className="docs-callout">
        <ul>
          <li>The correct stock or crypto asset.</li>
          <li>The reported headlines or a cautious explanation grounded in them.</li>
          <li>Publisher names, dates and links you can open.</li>
          <li>A clear note when coverage is stale, missing or too limited to answer the question.</li>
        </ul>
      </InsetPanel>
    </DocsSection>
  </DocsArticle>;
}
