import { Check, Code2, Plug } from "lucide-react";
import CopyButton from "@/components/site/copy-button";
import DocsArticle, { DocsSection } from "@/components/site/docs-article";
import DocsMcpConnection from "@/components/site/docs-mcp-connection";
import { CardTray, FeatureCard, PageButton } from "@/components/site/public-page";
import { RAREBIRD_FIRST_QUESTION } from "@/components/site/connection-details";

export const metadata = {
  title: "Get started with Rarebird",
  description: "Connect your AI assistant to Rarebird, ask your first market question, or build with the API. Clear setup steps and copyable examples.",
};

const QUESTIONS = [
  { label: "Recent news", text: RAREBIRD_FIRST_QUESTION },
  { label: "Company research", text: "Use Rarebird to research NVIDIA. What changed recently, and what is still uncertain?" },
];

export default function DocsOverview() {
  return <DocsArticle
    eyebrow="Documentation"
    title="Get started with Rarebird."
    description="Give your AI assistant access to recent stock and crypto news, research and market data. Connect once, then ask in your own words."
    actions={<><PageButton href="/docs/quickstart">Connect your agent</PageButton><PageButton href="/docs/connect#first-rest-requests" variant="secondary">Build with the API</PageButton></>}
    note={<span className="docs-access-note"><Check size={15} aria-hidden="true" /> Free public access <span>·</span> No Rarebird account or API key</span>}
  >
    <DocsSection id="choose-your-path" eyebrow="Start here" title="How do you want to use Rarebird?">
      <CardTray columns={2}>
        <FeatureCard
          href="/docs/quickstart"
          icon={<Plug size={32} aria-hidden="true" />}
          eyebrow="For assistant users"
          title="Connect your AI agent"
          description="Follow the steps for Claude, ChatGPT, Cursor, Codex or another MCP client."
          action="Start setup"
        />
        <FeatureCard
          href="/docs/connect#first-rest-requests"
          icon={<Code2 size={32} aria-hidden="true" />}
          eyebrow="For developers"
          title="Build with the API"
          description="Copy a working request, choose a tool and handle the response in your app."
          action="Open API examples"
        />
      </CardTray>
      <p className="docs-small docs-inline-note">Want to try Rarebird first? <a href="/docs/try">Ask a question in your browser</a>. No setup needed.</p>
    </DocsSection>

    <DocsSection id="connection" title="Already know how to add an MCP server?">
      <p>Use this URL in your assistant’s connection settings. MCP is the standard that lets your assistant call Rarebird’s tools.</p>
      <DocsMcpConnection />
      <PageButton href="/docs/quickstart" variant="text">Show me where to paste it</PageButton>
    </DocsSection>

    <DocsSection id="questions-to-ask" title="Then ask your first question">
      <CardTray columns={2}>
        {QUESTIONS.map(question => <FeatureCard key={question.label} className="docs-question-card" title={question.label} description={<>“{question.text}”</>}>
          <CopyButton text={question.text} label="Copy question" />
        </FeatureCard>)}
      </CardTray>
      <p className="docs-small docs-inline-note">A working connection shows a Rarebird tool call and returns sources and dates. If data is missing or old, your assistant should say so.</p>
    </DocsSection>

    <DocsSection id="market-attention" title="Which assets deserve a closer look?">
      <p>The <a href="/app/stocks">stock</a> and <a href="/app/crypto">crypto</a> workspaces rank available headline evidence from the past four publication hours using identity × relevance × novelty × materiality, recency decay and bounded evidence-cluster boosts.</p>
      <p>Read <code>GET /api/v2/attention?asset=equity&amp;limit=10</code> (REST-only; <code>asset</code> is <code>equity</code> or <code>crypto</code>, limit 1–50). The two classes are ranked separately. Check <code>status</code>, <code>window</code>, <code>valid_until</code> and <code>coverage</code> before quoting a rank. Partial coverage is not a market-wide scan; expired snapshots are not current.</p>
      <p><code>GET /api/v2/stock-attention</code> stays available as a compatibility alias for the equity default. The 0–100 attention index is a research heuristic—not a probability, price forecast or buy recommendation. Headline novelty is not verified against comprehensive history or proof that news is unpriced. Reads use saved judgments only, without inference or trades. <a href="https://github.com/thepeternemec/rarebird/blob/main/docs/STOCK_ATTENTION.md">Read the formula and limitations</a>.</p>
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
