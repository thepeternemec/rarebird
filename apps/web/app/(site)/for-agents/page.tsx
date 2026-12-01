import { Braces, Cable, ListChecks, MessageSquareText, Radio } from "lucide-react";
import CopyButton from "@/components/site/copy-button";
import {
  CardTray,
  FeatureCard,
  PageButton,
  PageFAQ,
  PageHero,
  PageSection,
  PublicPage,
  SectionHeading,
  TerminalPanel,
  WorkflowRibbon,
} from "@/components/site/public-page";
import AgentCallExplorer from "./agent-call-explorer";
import "./for-agents.css";

export const metadata = {
  title: "Rarebird for agents | MCP and REST",
  description: "Give your agent source-linked stock and crypto news, quotes, SEC filings, token data and market evidence through Rarebird’s MCP server or REST API.",
  alternates: { canonical: "/for-agents" },
};

const origin = "https://www.rarebird.network";
const tools = [
  { view: "Stock screener", detail: "Developing setups, screening measurements and updates as conditions change.", mcp: ["rarebird_stock_screener"], rest: ["GET /v2/stock-screener"] },
  { view: "News and signals", detail: "Grouped reporting, original links and publication times.", mcp: ["rarebird_stories", "rarebird_discovery"], rest: ["GET /v2/stories", "GET /v2/discovery"] },
  { view: "Prices and market data", detail: "Reference quotes, crypto prices, and ranked market snapshots.", mcp: ["rarebird_research", "rarebird_prices"], rest: ["POST /v2/research", "GET /v2/prices", "GET /v2/markets"] },
  { view: "Filings and reported figures", detail: "SEC disclosures and comparable reported periods for four issuers.", mcp: ["rarebird_catalysts"], rest: ["GET /v2/catalysts"] },
  { view: "Reviews and market evidence", detail: "Candidates, measured comparisons and checks for six pilot assets.", mcp: ["rarebird_opportunities", "rarebird_intelligence"], rest: ["GET /v2/opportunities", "GET /v2/intelligence"] },
  { view: "Crypto market indicators", detail: "Market breadth, funding, DEX volume and sentiment.", mcp: ["rarebird_market_briefing", "rarebird_signals", "rarebird_fear_greed"], rest: ["GET /v2/signals", "GET /v2/sentiment"] },
  { view: "Token contracts", detail: "Exact-address DEX pools and issuer records where available.", mcp: ["rarebird_token_intelligence"], rest: ["GET /v2/tokens"] },
  { view: "Ticker briefs", detail: "A sourced brief with risks, coverage and what to check next.", mcp: ["rarebird_investment"], rest: ["POST /v2/investment"] },
];

export default function ForAgents() {
  return <PublicPage active="/for-agents" className="rb-agent-page">
    <PageHero
      eyebrow="Rarebird for agents"
      id="agent-title"
      title={<>One connection.<br /><span>All of Rarebird’s tools.</span></>}
      description="Give your assistant access to stock setups, news, filings and market data through a single MCP connection. Public access needs no API key."
      actions={<>
        <CopyButton text={origin + "/api/mcp"} label="Copy MCP connection URL" copiedLabel="MCP URL copied" className="rb-page-button rb-page-button--primary" />
        <PageButton variant="secondary" href="/docs/quickstart">Setup instructions</PageButton>
      </>}
      note={<><code className="rb-agent-hero-endpoint">{origin}/api/mcp</code><p>In your assistant’s settings, add a remote MCP server named Rarebird and paste this URL.</p></>}
    />

    <PageSection aria-labelledby="agent-workflow-heading" className="rb-agent-workflow">
      <SectionHeading
        eyebrow="Question → tool → evidence"
        id="agent-workflow-heading"
        title="From question to evidence."
        description="Ask in your own words. Your agent chooses the tool, then reads the coverage and the result together."
        align="center"
      />
      <WorkflowRibbon steps={[
        { title: "You ask", detail: "“What stock setups are developing?”", icon: <MessageSquareText size={24} aria-hidden="true" /> },
        { title: "Your agent calls Rarebird", detail: <code>rarebird_stock_screener</code>, icon: <Radio size={24} aria-hidden="true" /> },
        { title: "Evidence comes back", detail: "Feed readiness and any active setups, with reasons and expiry.", icon: <ListChecks size={24} aria-hidden="true" /> },
      ]} />
      <div className="rb-agent-section-action"><PageButton href="#tool-explorer" variant="text">Try a live request</PageButton></div>
    </PageSection>

    <AgentCallExplorer origin={origin} />

    <PageSection id="coverage" aria-labelledby="agent-coverage-heading">
      <SectionHeading
        eyebrow="The tool catalog"
        id="agent-coverage-heading"
        title={<>From app view<br />to tool call.</>}
        description="The same capabilities, ready for your assistant or your own application. REST paths below use the /api base URL."
      />
      <CardTray columns={2} className="rb-agent-tool-catalog">
        {tools.map((row, index) => <FeatureCard key={row.view} eyebrow={String(index + 1).padStart(2, "0")} title={row.view} description={row.detail}>
          <dl className="rb-agent-tool-routes">
            <div><dt>MCP tool</dt><dd>{row.mcp.map(tool => <code key={tool}>{tool}</code>)}</dd></div>
            <div><dt>REST endpoint</dt><dd>{row.rest.map(route => <code key={route}>{route}</code>)}</dd></div>
          </dl>
        </FeatureCard>)}
      </CardTray>
      <p className="rb-agent-coverage-note">Research stock quotes come from Alpaca. Read bid, ask, quote time and feed coverage through REST <code>/v2/stock-quotes</code>; the displayed midpoint is not a last-trade price. Use REST <code>/v2/markets</code> for rankings and seven-day crypto price series when supplied.</p>
      <PageButton variant="text" href="/docs/connect">Developer reference</PageButton>
    </PageSection>

    <PageSection aria-labelledby="agent-connect-heading">
      <SectionHeading eyebrow="Two ways in" id="agent-connect-heading" title="Connect Rarebird." description="Use one remote MCP server, or call the same capabilities over REST." />
      <CardTray columns={2} className="rb-agent-connect-tray">
        <FeatureCard icon={<Cable size={24} aria-hidden="true" />} eyebrow="For assistants" title="One MCP server." description="Add this URL once in your assistant’s remote MCP settings, name the connection Rarebird, and enable the tools. This connection includes every tool shown above. Public access needs no API key.">
          <TerminalPanel title="Remote MCP URL" action={<CopyButton text={origin + "/api/mcp"} label="Copy MCP URL" copiedLabel="MCP URL copied" />}>
            <pre tabIndex={0} aria-label="MCP connection URL"><code>{origin}/api/mcp</code></pre>
          </TerminalPanel>
          <PageButton href="/docs/quickstart" variant="text">MCP setup guide</PageButton>
        </FeatureCard>
        <FeatureCard icon={<Braces size={24} aria-hidden="true" />} eyebrow="For developers" title="A direct REST API." description="Use the same capabilities from your own agent, script, or application. Responses expose source and coverage information where available.">
          <TerminalPanel title="REST API base" action={<CopyButton text={origin + "/api"} label="Copy REST API base URL" copiedLabel="REST API base URL copied" />}>
            <pre tabIndex={0} aria-label="REST API base URL"><code>{origin}/api</code></pre>
          </TerminalPanel>
          <PageButton href="/docs/connect#first-rest-requests" variant="text">First REST requests</PageButton>
        </FeatureCard>
      </CardTray>
      <div className="rb-agent-collection" id="collection">
        <PageFAQ items={[{
          question: "How often is news collected?",
          answer: <><p>The shared catalog is checked every ten minutes. On request, NVIDIA, Apple, Microsoft, Alphabet, Bitcoin, and Ethereum can be checked every minute for a 15-minute session.</p><PageButton href="/docs/connect#first-rest-requests" variant="text">Read the collection controls</PageButton></>,
        }]} />
      </div>
    </PageSection>
  </PublicPage>;
}
