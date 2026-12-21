import { pageMetadata } from "@/lib/seo";
import { Check, Code2, Plug } from "lucide-react";
import CopyButton from "@/components/site/copy-button";
import DocsArticle, { DocsSection } from "@/components/site/docs-article";
import DocsMcpConnection from "@/components/site/docs-mcp-connection";
import { CardTray, FeatureCard, PageButton } from "@/components/site/public-page";
import { RAREBIRD_FIRST_QUESTION } from "@/components/site/connection-details";

export const metadata = pageMetadata('/docs', 'Stock & Crypto MCP and API Documentation | Rarebird', 'Connect an AI agent to Rarebird, explore stock and crypto evidence, and build with five read-only MCP tools and REST capabilities.');

const QUESTIONS = [
  { label: "Recent news", text: RAREBIRD_FIRST_QUESTION },
  { label: "Company research", text: "Use Rarebird to research NVIDIA. What changed recently, and what is still uncertain?" },
];

export default function DocsOverview() {
  return <DocsArticle
    eyebrow="Documentation"
    title="Get started with Rarebird"
    description="Explore stock and crypto signals in your AI assistant or build a feed with the same evidence using the REST API."
    actions={<><PageButton href="/docs/quickstart">Agent setup</PageButton><PageButton href="/docs/connect#first-rest-requests" variant="secondary">REST API</PageButton></>}
    note={<span className="docs-access-note"><Check size={15} aria-hidden="true" /> Free access without an API key</span>}
  >
    <DocsSection id="choose-your-path" title="Choose your setup">
      <CardTray columns={2}>
        <FeatureCard
          href="/docs/quickstart"
          icon={<Plug size={32} aria-hidden="true" />}
          eyebrow="MCP"
          title="Connect your AI agent"
          description="Follow the steps for Claude, ChatGPT, Cursor, Codex or another MCP client."
          action="Start setup"
        />
        <FeatureCard
          href="/docs/connect#first-rest-requests"
          icon={<Code2 size={32} aria-hidden="true" />}
          eyebrow="REST API"
          title="Build with the API"
          description="Copy a working request, choose a tool and handle the response in your app."
          action="Open API examples"
        />
      </CardTray>
      <p className="docs-small docs-inline-note">Prefer to explore first? <a href="/app">Browse signals in the app</a> without any setup.</p>
    </DocsSection>

    <DocsSection id="connection" title="MCP server URL">
      <p>Use this URL in your assistant’s connection settings. MCP is the standard that lets your assistant call Rarebird’s tools.</p>
      <DocsMcpConnection />
      <PageButton href="/docs/quickstart" variant="text">Show me where to paste it</PageButton>
    </DocsSection>

    <DocsSection id="questions-to-ask" title="Ask your first question">
      <CardTray columns={2}>
        {QUESTIONS.map(question => <FeatureCard key={question.label} className="docs-question-card" title={question.label} description={<>“{question.text}”</>}>
          <CopyButton text={question.text} label="Copy question" />
        </FeatureCard>)}
      </CardTray>
      <p className="docs-small docs-inline-note">A working connection shows a Rarebird tool call and returns sources and dates. If data is missing or old, your assistant should say so.</p>
    </DocsSection>

    <DocsSection id="market-attention" title="Which assets deserve a closer look?">
      <p>Open <a href="/app/stocks">Stocks</a> or <a href="/app/crypto">Crypto</a> in the app to see recent moves alongside reporting. Each signal links to its source and shows what to check next.</p>
      <p>For a crypto feed, call <code>rarebird_attention</code> or use <code>GET /api/v3/attention?asset=crypto</code>. Check <code>coverage</code> and the expiry times before acting on a result. A high score marks a research priority. It cannot predict returns.</p>
      <PageButton href="/docs/intelligence" variant="text">How to read a signal</PageButton>
    </DocsSection>

    <DocsSection id="what-to-expect" title="What Rarebird gives you">
      <CardTray columns={2}>
        <FeatureCard title="News and research" description="Recent headline metadata, source links and answers grounded in the available evidence. Full article text is not included." />
        <FeatureCard title="Market context" description="Reference prices and market readings where available. Detailed signal measurements cover a smaller pilot." />
        <FeatureCard title="Clear coverage" description={<>The news catalog covers 2,116 stocks, crypto, index, commodity, bond and ETF topics. Availability varies. <a href="/docs/data">Check coverage and freshness</a>.</>} />
        <FeatureCard title="Lookups when you ask" description="Your assistant chooses the tools. Scheduled briefings require a schedule in your assistant or workflow." />
      </CardTray>
      <PageButton href="/docs/quickstart" variant="text">Connect your agent</PageButton>
    </DocsSection>
  </DocsArticle>;
}
