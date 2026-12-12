import { pageMetadata } from "@/lib/seo";
import CopyButton from "@/components/site/copy-button";
import CoreCapabilities from "@/components/site/core-capabilities";
import DocsArticle, { DocsSection } from "@/components/site/docs-article";
import DocsMcpConnection from "@/components/site/docs-mcp-connection";
import DocsDeveloperStart from "@/components/site/docs-developer-start";
import { PageButton, TerminalPanel } from "@/components/site/public-page";

export const metadata = pageMetadata('/docs/connect', 'Financial Market API & MCP Tool Reference | Rarebird', 'Explore Rarebird’s five MCP tools and REST endpoints for asset search, market attention, price and news overviews, evidence feeds and research.');
const ASSET = `curl --fail-with-body 'https://www.rarebird.network/api/v3/asset?asset=AAPL'`;
const FEED = `curl --fail-with-body 'https://www.rarebird.network/api/v3/feed?asset=AAPL'

# Later, pass the returned cursor using URL encoding.
curl --fail-with-body --get 'https://www.rarebird.network/api/v3/feed' \\
  --data-urlencode 'asset=AAPL' \\
  --data-urlencode 'cursor=YOUR_SAVED_CURSOR'`;

export default function DocsConnect() {
  return <DocsArticle eyebrow="Developer reference" title="Five capabilities. One evidence layer."
    description="Search for an asset, discover what needs attention, open its overview, follow the evidence or ask a question. MCP and REST use the same readers."
    actions={<><PageButton href="#first-rest-requests">Make a request</PageButton><PageButton href="/docs/quickstart" variant="secondary">Connect your agent</PageButton></>}>
    <DocsSection id="connection" title="Connect once"><span id="mcp" />
      <p>Public MCP access needs no account or API key. A fresh connection advertises exactly five tools.</p>
      <DocsMcpConnection />
    </DocsSection>
    <DocsSection id="choose-a-tool" title="Choose one of five capabilities">
      <CoreCapabilities />
      <p><code>asset</code> accepts a company name, ticker or exact <code>beat_id</code>. A shared symbol such as SUI returns candidates; choose the stock or crypto identity before continuing. Search returns catalog identities without fetching market data.</p>
      <p>For a user’s question, call <code>rarebird_research</code> with the actual question. Lead with its plain-language answer and uncertainty; show scores and supporting evidence when asked.</p>
      <p className="docs-small">Function schemas are available at <a href="/api/v2/tools"><code>/api/v2/tools</code></a>. The <a href="/api">API root</a> lists the five primary REST operations.</p>
    </DocsSection>
    <DocsSection id="first-rest-requests" title="Make your first REST request">
      <DocsDeveloperStart />
      <TerminalPanel title="Price + useful news + attention" action={<CopyButton text={ASSET} label="Copy asset overview request" />}>
        <pre tabIndex={0}><code>{ASSET}</code></pre>
      </TerminalPanel>
    </DocsSection>
    <DocsSection id="feed-cursors" title="One feed for now and later">
      <p>Use <code>/v3/feed</code> for the first page, then call that same endpoint with <code>cursor</code> for later arrivals. This replaces separate news, changes, briefs and scored-feed tools in the main interface.</p>
      <TerminalPanel title="Read accepted evidence and follow changes" action={<CopyButton text={FEED} label="Copy feed requests" />}>
        <pre tabIndex={0}><code>{FEED}</code></pre>
      </TerminalPanel>
      <p>Follow every page while <code>has_more</code>, then save the latest returned cursor. To read older accepted items, pass <code>history_cursor</code> as <code>before</code>. Keep history and changes cursors separate. Cursors expire after twelve hours or a cold memory reset; evidence is limited to the rolling twelve-hour window.</p>
      <p>Changes follow scoring completion, so a previously collected article can arrive when its saved Jev assessment becomes available. A cursor from a raw legacy feed requires a new baseline.</p>
    </DocsSection>
    <DocsSection id="read-responses" title="Useful evidence, explicit gaps">
      <p>The feed requires saved identity ≥0.90, relevance ≥0.65 and materiality ≥0.40. Rejected matches, missing required scores and known duplicate reports are omitted. Source links, original headlines, publication/receipt times and model provenance remain attached. Missing optional scores stay null.</p>
      <p>The asset overview returns <code>quote</code>, <code>news</code>, <code>attention</code> and per-section <code>coverage</code>. A price failure does not hide news. Old observations remain labeled stale with their original time; reporting never substitutes for a missing quote.</p>
      <p>Check <code>status</code>, coverage, timestamps and expiry. Partial or empty evidence does not establish that nothing happened. A nearby headline does not prove what caused a price move. Public reads and questions never invoke a new model, start collection, notify or trade.</p>
    </DocsSection>
    <DocsSection id="access-and-limits" title="Access and limits">
      <p>Public MCP and REST reads need no account key during early access. Sign-in, key issuance, metered credit and billing are disabled. Use reasonable request rates and avoid tight retries. Your assistant may charge separately.</p>
      <p>Handle <code>400</code> invalid arguments/cursors, <code>404</code> unknown identities, <code>410</code> expired cursors, <code>429</code> rate limits and <code>503</code> unavailable evidence. Follow Retry-After and avoid tight retries. Ambiguous asset selectors return <code>needs_clarification</code> with candidates.</p>
    </DocsSection>
    <DocsSection id="compatibility" title="Existing integrations and advanced diagnostics"><span id="stock-screener" /><span id="asset-engine" /><span id="token-intelligence" />
      <p>A small set of read-only v2 adapters supports the stock and crypto workspace. Removed SQL engines return retired-operation errors; old MCP aliases are not advertised or callable. New integrations should use the five operations above.</p>
      <p>Original retained candidates and complete saved judgments remain available in <code>/v2/events</code> and <code>/v2/typesafe-data</code>, including rejected mappings and original successful batch inputs and outputs. Failed or ambiguous paid attempts remain conservative spend receipts; they do not have invented answers. They are diagnostic reads, not the filtered user feed.</p>
      <p id="jev-predictions">Jev scores are semantic judgments, not price forecasts or verified facts. Public reads do not trigger inference. See the <a href="https://github.com/thepeternemec/rarebird/blob/main/docs/CORE_API.md">core API and compatibility guide</a>, <a href="/docs/data">coverage and freshness</a> and <a href="/docs/intelligence">signals and evidence</a>.</p>
    </DocsSection>
  </DocsArticle>;
}
