import { pageMetadata } from "@/lib/seo";
import CopyButton from "@/components/site/copy-button";
import DocsArticle, { DocsSection, DocsTable } from "@/components/site/docs-article";
import { PageButton, TerminalPanel } from "@/components/site/public-page";

export const metadata = pageMetadata('/docs/intelligence', 'Market Anomaly Signals & Measurements | Rarebird', 'Understand Rarebird’s market measurements, attention judgments, review decisions and uncertainty. Learn how to interpret stock and crypto evidence.');

const METRICS = [
  ["Asset return", "How the identified venue market changed over the displayed window."],
  ["Market comparison", "A named comparison market. Stock tokens use QQQx; crypto uses peers that exclude the asset itself."],
  ["Residual move", "The part of the move left after adjusting for the fitted comparison-market exposure and baseline."],
  ["Relative volume", "Recent traded volume compared with the median of earlier windows."],
  ["Spread and book impact", "Observed trading costs estimated from the displayed order book. These exclude fees and execution latency."],
  ["Beta and fit", "The estimated relationship to the comparison market, its sample size and descriptive fit. These are not causal estimates."],
];
const REQUEST = "GET /api/v2/intelligence?beat_id=b_bb964843350e&context=fundamentals";

export default function IntelligenceDocs() {
  return <DocsArticle
    eyebrow="Rarebird / Intelligence"
    title={<>Understand<br />the signal.</>}
    description="Inspect available deterministic market measurements. The older generative signal pilot is retired; headline identity and relevance now use the TypeSafe asset engine."
    actions={<><PageButton href="#read-the-view">Read the view</PageButton><PageButton href="/docs/quickstart" variant="secondary">Connect your agent</PageButton></>}
  >
    <DocsSection id="agent-value" title="Current engine and historical pilot">
      <p>The older generative model and its current signal construction are retired. <a href="/app/engine">Open the TypeSafe asset engine</a> for raw-headline identity and relevance judgments. The signal schemas below describe historical audit data; deterministic market observations can remain available independently.</p>
      <p>Rarebird gives a compatible agent source-linked reporting, a conditional interpretation, market checks and reasons to review, wait or reassess. The agent can bring those into your conversation. A review signal asks for investigation; it does not place a trade or deliver a notification.</p>
      <PageButton href="/docs/quickstart" variant="text">Connect your agent</PageButton>
    </DocsSection>

    <DocsSection id="read-the-view" title="Read the plain-language view">
      <DocsTable label="Plain-language signal views">
        <table>
          <thead><tr><th>View</th><th>Meaning</th></tr></thead>
          <tbody>
            <tr><td>Review now</td><td>A fresh information change, measured response and applicable checks qualify for a closer review.</td></tr>
            <tr><td>Keep watching</td><td>The development may matter, but confirmation is missing, the move is advanced, or the information is no longer fresh.</td></tr>
            <tr><td>Reassess</td><td>The evidence contradicts the premise or measured behavior goes against the hypothesis.</td></tr>
            <tr><td>Waiting for data or analysis</td><td>A reliable current view is not available. Older evidence may remain visible, with alerts held.</td></tr>
            <tr><td>Outside this focus</td><td>The story does not match the selected business, funding or risk context.</td></tr>
          </tbody>
        </table>
      </DocsTable>
    </DocsSection>

    <DocsSection id="optional-numbers" title="Explore the optional numbers">
      <p>On the <a href="/app/research?beat=b_bb964843350e#evidence">asset inspector</a>, open <strong>See the numbers and checks</strong> for the exact values, thresholds, timestamps and model baseline. Open <strong>Read the reasoning and sources</strong> for the full hypothesis, original reports, uncertainty and revision history.</p>
      <DocsTable label="Optional market measurements">
        <table>
          <thead><tr><th>Measurement</th><th>What it describes</th></tr></thead>
          <tbody>{METRICS.map(([name, meaning]) => <tr key={name}><td>{name}</td><td>{meaning}</td></tr>)}</tbody>
        </table>
      </DocsTable>
      <p>The default graph shows observed asset movement against its comparison market. It is not a forecast. Stock graphs use related xStock venue prices, not a consolidated underlying-share tape.</p>
    </DocsSection>

    <DocsSection id="pilot-and-policy" title="Pilot coverage and initial rules">
      <p>The pilot covers NVIDIA, Apple, Microsoft, Alphabet, Bitcoin and Ethereum. Stocks are measured through identified Kraken xStock USD pairs; Bitcoin and Ethereum use same-venue spot markets and self-excluding peer comparisons.</p>
      <p>The initial policy requires fresh reporting and completed analysis, a meaningful information change, a supported reported condition, a pre-information baseline and current traded prices. Confirmation also checks participation, spread, book costs and whether the move is already extended or fading.</p>
      <p>For the exact heuristic thresholds, fitting windows, pair identities and collection schedule, read the <a href="https://github.com/thepeternemec/rarebird/blob/main/docs/QUANTITATIVE.md" target="_blank" rel="noopener noreferrer">quantitative methodology</a>. Thresholds remain research rules awaiting calibration.</p>
    </DocsSection>

    <DocsSection id="independent-discovery" title="Find the move before choosing a story">
      <p>The independent market scan can start an investigation without a headline thesis. It looks for unusual 15-minute, 30-minute and one-hour moves relative to the market comparison, then checks them against earlier scored windows. Each comparison uses a model fitted before that window starts.</p>
      <p>Volatility context helps distinguish an isolated dislocation from a changing environment. Recent checked interpretations can support, oppose or leave the move unexplained; that link does not establish its cause. The same existing venue data powers the scan.</p>
      <p>A detected episode freezes its first reference and fitted model, then measures later observations. Repeated scans do not restart the same episode. Historical rarity is not the probability of a profitable trade, and discovery does not bypass the review-alert checks. Open <strong>Independent discovery and frozen outcomes</strong> inside the optional numbers for the research record.</p>
      <p>Agents receive this through <code>quantitative.research</code>, including its scan time, quality state, windows and episode records, even when no news construction is available.</p>
    </DocsSection>

    <DocsSection id="forward-record" title="What the forward record measures">
      <p>Decisions and reference quotes are frozen before 15-minute, one-hour and four-hour outcomes are observed. The detailed view separates all constructions from qualified alerts and counts pending or missed observations. Returns are before fees and are not executable profit and loss or evidence of outperformance.</p>
    </DocsSection>

    <DocsSection id="agent-response" title="Read it through your agent">
      <p>Call <code>rarebird_intelligence</code> with a resolved <code>beat_id</code> and an optional <code>context</code>: <code>fundamentals</code>, <code>liquidity</code> or <code>risk</code>. REST accepts the same selection:</p>
      <TerminalPanel className="docs-code" title="REST · stored intelligence" action={<CopyButton text={REQUEST} label="Copy request" />}>
        <pre tabIndex={0} aria-label="Stored intelligence REST request"><code>{REQUEST}</code></pre>
      </TerminalPanel>
      <p>Responses include <code>signals</code> for reporting and interpretation, <code>constructions</code> for context-qualified decisions, <code>quantitative</code> for measurements and forward records, and <code>alerts</code> for the measured review journal. Inspect source freshness, analysis status, measurement times and hold reasons. Public reads do not start generation.</p>
    </DocsSection>
  </DocsArticle>;
}
