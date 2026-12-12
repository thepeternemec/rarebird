import { pageMetadata } from "@/lib/seo";
import CopyButton from "@/components/site/copy-button";
import DocsArticle, { DocsSection } from "@/components/site/docs-article";
import { InsetPanel, PageButton, TerminalPanel, WorkflowRibbon } from "@/components/site/public-page";
import "./try.css";

export const metadata = pageMetadata('/docs/try', 'Stock & Crypto Research with AI Agents | Rarebird', 'Ask stock and crypto research questions through a connected AI agent or REST API. Explore plain-language answers, saved market attention and evidence.');
const REQUEST = `curl -X POST "https://www.rarebird.network/api/v3/research" \\
  -H "Content-Type: application/json" \\
  -d '{"question":"What could change the outlook for NVIDIA?"}'`;

export default function TryRarebird() {
  return <DocsArticle
    className="docs-try-guide"
    eyebrow="Your question · an evidence-led answer"
    title="Understand the picture."
    description="Ask your connected assistant what could matter, what the market confirms and what would change the view. Question research remains available through MCP and REST; the app focuses on saved market attention and evidence."
    actions={<><PageButton href="/docs/quickstart">Connect your assistant</PageButton><PageButton href="/app/stocks#market-attention" variant="secondary">Explore market attention</PageButton></>}
  >
    <InsetPanel className="docs-research-workbench" id="explore-attention">
      <h2>Explore evidence in the market workspace.</h2>
      <p>Open attention findings alongside the selected asset’s reporting, market measurements and supporting evidence. The app does not include a question form.</p>
      <PageButton href="/app/stocks#market-attention">Explore stock attention</PageButton>{" "}
      <PageButton href="/app/crypto#market-attention" variant="secondary">Explore crypto attention</PageButton>
    </InsetPanel>

    <DocsSection id="from-a-question-to-a-next-check" title="From a question to a next check">
      <WorkflowRibbon orientation="vertical" className="docs-long-workflow" label="From a question to a next check" steps={[
        { title: "Ask your assistant naturally.", detail: "Name a company or crypto asset and use rarebird_research. Compare up to three. Ambiguous tickers need an exact match." },
        { title: "Keep the evidence.", detail: "Read the explanation alongside its supporting reasoning, original sources and dates. The API also returns structured evidence for agents." },
        { title: "Know what would change the view.", detail: "Read the unknowns and observable next checks. Missing measurements cannot establish a price reaction or timing signal." },
      ]} />
      <p>Search resolves identities in the 2,116-topic catalog. Price and scored-news coverage are bounded and may be partial; catalog membership does not guarantee a current finding.
        Questions requiring older history, full reports or unavailable market data will show those limits.</p>
    </DocsSection>

    <DocsSection id="bring-this-flow-into-your-agent" title="Bring this flow into your agent">
      <p>Connect the remote MCP server and ask your assistant to use <code>rarebird_research</code> with your actual question.
        Attention questions explain the same persisted asset assessments available in the market workspace.</p>
      <PageButton href="/docs/quickstart">Connect your assistant</PageButton>
    </DocsSection>

    <DocsSection id="use-the-api" title="Use the API">
      <TerminalPanel className="docs-code" title="Question research" action={<CopyButton text={REQUEST} label="Copy request" />}>
        <pre tabIndex={0} aria-label="Question research REST request"><code>{REQUEST}</code></pre>
      </TerminalPanel>
      <p>Research reads saved assessments and available evidence without invoking a writing model. It does not activate one-minute collection or send alerts. Public access is free during early access and rate limited.</p>
    </DocsSection>
  </DocsArticle>;
}
