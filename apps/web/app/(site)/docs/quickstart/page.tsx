import { pageMetadata } from "@/lib/seo";
import CoreCapabilities from "@/components/site/core-capabilities";
import { Check } from "lucide-react";
import CopyButton from "@/components/site/copy-button";
import AgentInstructions from "@/components/site/agent-instructions";
import DocsArticle, { DocsSection } from "@/components/site/docs-article";
import DocsMcpConnection from "@/components/site/docs-mcp-connection";
import DocsAgentSetup from "@/components/site/docs-agent-setup";
import { InsetPanel, PageButton, TerminalPanel, WorkflowRibbon } from "@/components/site/public-page";
import { RAREBIRD_FIRST_QUESTION } from "@/components/site/connection-details";

export const metadata = pageMetadata('/docs/quickstart', 'Connect Rarebird MCP to Your AI Agent | Rarebird', 'Set up the Rarebird financial market MCP server in Claude, ChatGPT, Cursor or Codex. Copy the connection URL and test a stock or crypto lookup.');

const HELP = [
  { question: "Where do I paste the connection URL?", answer: <>In your assistant’s remote MCP server settings. Choose your assistant above for the exact steps. Pasting the URL into an ordinary chat message does not enable Rarebird.</> },
  { question: "Do I need a Rarebird account or API key?", answer: <>Public MCP access needs neither. Choose <strong>None</strong> or <strong>No authentication</strong> when asked. Your assistant may have its own subscription or workspace requirements.</> },
  { question: "My assistant answers without using Rarebird", answer: <>Enable Rarebird for the conversation and ask it to “use Rarebird” explicitly. Look for a tool call. If the connector is unavailable, check your assistant’s account and workspace permissions.</> },
  { question: "The connection works but a lookup is empty", answer: <>Try the asset’s full name or ticker, and ask for its coverage and last successful check time. An empty result can mean there are no recent matching headlines. <a href="/status">Check service status</a> if the tool reports an error.</> },
];

export default function DocsQuickstart() {
  return <DocsArticle
    eyebrow="Agent setup"
    title="Connect your AI agent."
    description="Add Rarebird as an MCP connection to use five tools for search, attention, asset overviews, evidence feeds and research. Follow these three steps."
    actions={<><PageButton href="#add-rarebird">Start setup</PageButton><PageButton href="/docs/try" variant="secondary">Try a live question</PageButton></>}
    note={<span className="docs-access-note"><Check size={15} aria-hidden="true" /> Free public access <span>·</span> No Rarebird account or API key</span>}
  >
    <WorkflowRibbon className="docs-setup-flow" label="Connect Rarebird in three steps" steps={[
      { title: "Copy the URL", detail: "Use the public MCP endpoint." },
      { title: "Choose your assistant", detail: "Follow your client’s setup." },
      { title: "Test a lookup", detail: "Check the sources and dates." },
    ]} />

    <DocsSection id="five-capabilities" title="Five tools, matched to your task">
      <CoreCapabilities />
      <p>The asset overview combines price, useful news and attention. Feed follows later evidence through the same tool. Reconnect an existing client to refresh its tool list; older names remain callable for compatibility.</p>
    </DocsSection>

    <DocsSection id="add-rarebird" eyebrow="Step 01" title="Copy the connection URL">
      <DocsMcpConnection />
    </DocsSection>

    <DocsSection id="choose-assistant" eyebrow="Step 02" title="Choose your assistant">
      <p>Follow the instructions for the app you use.</p>
      <DocsAgentSetup />
    </DocsSection>

    <DocsSection id="first-question" eyebrow="Step 03" title="Test it in a new conversation">
      <p>Enable Rarebird in your chat, then send this question:</p>
      <TerminalPanel className="docs-question-terminal" title="A useful first question" action={<CopyButton text={RAREBIRD_FIRST_QUESTION} label="Copy test question" />}>
        <p className="docs-test-question">“{RAREBIRD_FIRST_QUESTION}”</p>
      </TerminalPanel>
      <InsetPanel className="docs-callout docs-connection-success">
        <strong>You’re connected when you see:</strong>
        <ul>
          <li>A Rarebird tool call in your assistant</li>
          <li>Headlines with source links and publication dates, or a clear report that no recent items are available</li>
        </ul>
      </InsetPanel>
      <p className="docs-small">A saved connector alone does not confirm a lookup worked. <a href="/connect">Check the Rarebird service</a> if your client cannot reach it; that check cannot verify your assistant’s settings.</p>
    </DocsSection>

    <DocsSection id="agent-instruction" title="Make Rarebird part of your research">
      <p>Try “What changed with NVIDIA?” or “What are the risks in Apple’s latest reporting?” For research questions, your assistant can choose the right Rarebird tool.</p>
      <InsetPanel className="docs-disclosures">
        <details className="docs-disclosure">
          <summary>Optional: tell your assistant when to use Rarebird</summary>
          <p>Add this to your assistant’s instructions, or send it in the chat.</p>
          <AgentInstructions />
        </details>
      </InsetPanel>
      <p className="docs-small docs-inline-note">For recurring briefings, set up a schedule in your assistant or workflow. Rarebird lookups do not create notifications or place trades.</p>
    </DocsSection>

    <DocsSection id="setup-help" title="Help with setup">
      <InsetPanel className="docs-disclosures">
        {HELP.map(item => <details className="docs-disclosure" key={item.question}>
          <summary>{item.question}</summary><p>{item.answer}</p>
        </details>)}
      </InsetPanel>
      <PageButton href="mailto:contact@rarebird.network" variant="text">Contact Rarebird</PageButton>
    </DocsSection>
  </DocsArticle>;
}
