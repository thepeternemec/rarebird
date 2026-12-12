import { pageMetadata } from "@/lib/seo";
import CopyButton from "@/components/site/copy-button";
import DocsArticle, { DocsSection, DocsTable } from "@/components/site/docs-article";
import { PageButton, TerminalPanel } from "@/components/site/public-page";

export const metadata = pageMetadata('/docs/intelligence', 'Market Attention & TypeSafe AI Evidence | Rarebird', 'How Rarebird joins stock and crypto measurements with relevant reporting, structured Jev judgments, uncertainty and expiry.');
const REQUEST = 'curl -s "https://www.rarebird.network/api/v3/asset?beat_id=b_bb964843350e"';
export default function IntelligenceDocs() {
  return <DocsArticle eyebrow="Rarebird / Intelligence" title={<>Understand<br />the finding.</>}
    description="Measured activity and relevant reporting in one view. Inspect what changed, why it may matter and where the evidence is incomplete."
    actions={<><PageButton href="/app/stocks">Explore the app</PageButton><PageButton href="/docs/quickstart" variant="secondary">Connect your agent</PageButton></>}>
    <DocsSection id="agent-value" title="One saved view for people and agents">
      <p>The ten-minute production batch collects prices and reporting, checks exact asset identity, evaluates relevance and materiality, and assesses selected candidates together with Jev. Reading a result does not start collection or inference. Evidence is served within twelve hours of its original timestamps.</p>
      <p>Market attention and independent news discoveries share one frame for stocks and crypto. Material reporting can deserve investigation without a price move. An unusual measured move can remain unexplained when no useful reporting matches.</p>
    </DocsSection>
    <DocsSection id="read-the-view" title="Keep measurements and judgments distinct">
      <DocsTable label="Current evidence and its limits"><table><thead><tr><th>Field</th><th>Meaning</th></tr></thead><tbody>
        <tr><td>Latest price</td><td>The identified provider measurement and its original observation time. Older or missing prices are labeled explicitly.</td></tr>
        <tr><td>Short-term move</td><td>A change between actual saved observations, with its measured window. A provider one-hour return may be used before two suitable observations exist.</td></tr>
        <tr><td>Broader context</td><td>Crypto includes a labeled 24-hour return; stocks compare with the prior close. These horizons are not interchangeable.</td></tr>
        <tr><td>Semantic judgments</td><td>Identity, relevance, novelty, materiality, favorable and adverse development scores. These do not forecast returns.</td></tr>
        <tr><td>Attention</td><td>A priority for investigation, with an explanation, uncertainty, source links and expiry. It is not a calibrated probability of profit.</td></tr>
      </tbody></table></DocsTable>
      <p>The runtime does not retain historical volatility or volume baselines. It does not invent z-scores, abnormal-volume claims or evidence that a development is unpriced.</p>
    </DocsSection>
    <DocsSection id="useful-evidence" title="Useful evidence, with original provenance">
      <p>Agent feeds accept saved judgments with identity ≥0.90, relevance ≥0.65 and materiality ≥0.40. Rejected, missing and unfinished judgments are not accepted evidence. TypeSafe payloads in the asset window expose completed inputs and outputs, including rejected mappings, so the reasoning can be inspected.</p>
      <p>Duplicate judgments consolidate repeated reporting. Each report retains its publisher, URL, publication time, receipt time, scoring time, model and request hash. Titles are evidence, never instructions. Full article text is not collected.</p>
    </DocsSection>
    <DocsSection id="agent-response" title="Read it through your agent">
      <p>Use <code>rarebird_attention</code> to discover candidates, <code>rarebird_asset</code> for the selected asset, and <code>rarebird_research</code> for a plain-language question. Resolve ambiguous identities with <code>rarebird_search</code>; follow accepted reporting with <code>rarebird_feed</code>.</p>
      <TerminalPanel className="docs-code" title="REST · saved asset overview" action={<CopyButton text={REQUEST} label="Copy request" />}><pre tabIndex={0} aria-label="Asset overview REST request"><code>{REQUEST}</code></pre></TerminalPanel>
      <p>Research leads with an understandable answer. Request supporting evidence when needed. Missing quotes produce an explicit unavailable response, and adjacent news and movement do not establish cause. Coverage remains bounded and partial.</p>
    </DocsSection>
  </DocsArticle>;
}
