import ResearchQuestion from "@/components/site/research-question";
import CopyButton from "@/components/site/copy-button";
import DocsArticle, { DocsSection } from "@/components/site/docs-article";
import { InsetPanel, PageButton, TerminalPanel, WorkflowRibbon } from "@/components/site/public-page";
import "./try.css";

export const metadata = {
  title: "Ask Rarebird",
  description: "Ask a stock or crypto research question. Get a direct answer, evidence, uncertainty and the next check.",
};
const REQUEST = `curl -X POST "https://www.rarebird.network/api/v2/research" \\
  -H "Content-Type: application/json" \\
  -d '{"question":"What could change the outlook for NVIDIA?"}'`;

export default function TryRarebird() {
  return <DocsArticle
    className="docs-try-guide"
    eyebrow="Your question · an evidence-led answer"
    title="Understand the picture."
    description="Ask what could matter, what the market confirms and what would change the view. Rarebird checks the available evidence and explains its answer. No account or key needed."
    actions={<><PageButton href="#try-question">Ask a question</PageButton><PageButton href="/docs/quickstart" variant="secondary">Connect your assistant</PageButton></>}
  >
    <InsetPanel className="docs-research-workbench" id="try-question">
      <ResearchQuestion />
    </InsetPanel>

    <DocsSection id="from-a-question-to-a-next-check" title="From a question to a next check">
      <WorkflowRibbon orientation="vertical" className="docs-long-workflow" label="From a question to a next check" steps={[
        { title: "Ask naturally.", detail: "Name a company or crypto asset. Compare up to three. Ambiguous tickers need an exact match." },
        { title: "Inspect the reasoning.", detail: "The answer separates reporting from possible mechanisms and checks available market measurements. Expand the evidence to see sources and dates." },
        { title: "Know what would change the view.", detail: "Read the unknowns and observable next checks. Missing measurements cannot establish a price reaction or timing signal." },
      ]} />
      <p>News research covers the 2,116-asset catalog. Deeper measured market checks remain a six-asset pilot.
        Questions requiring older history, full reports or unavailable market data will show those limits.</p>
    </DocsSection>

    <DocsSection id="bring-this-flow-into-your-agent" title="Bring this flow into your agent">
      <p>Connect the remote MCP server and ask your assistant to use <code>rarebird_research</code> with your actual question.
        The browser above uses the same research flow.</p>
      <PageButton href="/docs/quickstart">Connect your assistant</PageButton>
    </DocsSection>

    <DocsSection id="use-the-api" title="Use the API">
      <TerminalPanel className="docs-code" title="Question research" action={<CopyButton text={REQUEST} label="Copy request" />}>
        <pre tabIndex={0} aria-label="Question research REST request"><code>{REQUEST}</code></pre>
      </TerminalPanel>
      <p>Research runs on demand. It does not activate one-minute collection or send alerts. Public access is free during early access and rate limited.</p>
    </DocsSection>
  </DocsArticle>;
}
