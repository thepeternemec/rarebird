"use client";

import { useState } from "react";
import { Cable, Check, Settings2 } from "lucide-react";
import CopyButton from "@/components/site/copy-button";
import { PixelArrowUpRight } from "@/components/site/interface-icons";
import { PublicPage, PageHero, PageButton, PageSection, SectionHeading, InsetPanel, TerminalPanel, WorkflowRibbon } from "@/components/site/public-page";
import "./connect.css";

const API_BASE = "https://www.rarebird.network/api";

const OPTIONS = [
  {
    id: "mcp",
    title: "MCP for assistants",
    blurb: "One connection gives your assistant all Rarebird tools.",
  },
  {
    id: "http",
    title: "REST API for developers",
    blurb: "REST endpoints. Works in any language.",
  },
  {
    id: "tools",
    title: "Tool calling",
    blurb: "Use the tool schemas in your own model integration.",
  },
] as const;

type OptionId = (typeof OPTIONS)[number]["id"];

const SNIPPETS: Record<OptionId, string> = {
  mcp: `{
  "mcpServers": {
    "rarebird": {
      "url": "${API_BASE}/mcp"
    }
  }
}`,
  http: `# 1. find the exact asset
curl -s "${API_BASE}/v3/search?query=nvidia"

# 2. read price, useful news and attention together
curl -s "${API_BASE}/v3/asset?asset=b_bb964843350e"

# 3. read accepted evidence, and keep the returned cursor
curl -s "${API_BASE}/v3/feed?asset=b_bb964843350e"

# later: use the same feed with its saved cursor
curl -s --get "${API_BASE}/v3/feed" --data-urlencode "asset=b_bb964843350e" --data-urlencode "cursor=YOUR_SAVED_CURSOR"`,
  tools: `// The schemas are served, not vendored — they cannot drift from the API.
const { tools } = await fetch("${API_BASE}/v2/tools").then((r) => r.json());

// Pass them to your model, execute what it calls, send the results back.
// Start with rarebird_research for a market question.
// Five capabilities: search, attention, asset overview, feed and research.`,
};

export default function Connect() {
  const [selected, setSelected] = useState<OptionId>("mcp");
  const [checking, setChecking] = useState(false);
  const [result, setResult] = useState("");
  /** One entry per round trip, in milliseconds. Drawn as bars, tallest = slowest. */
  const [bars, setBars] = useState<number[]>([]);

  const snippet = SNIPPETS[selected];

  // Check the service handshake and show health request timings.
  async function verify() {
    setChecking(true);
    setResult("");
    setBars([]);
    const timings: number[] = [];
    try {
      const response = await fetch(`/api/mcp`, {
        method: "POST",
        headers: { "Content-Type": "application/json", Accept: "application/json, text/event-stream" },
        body: JSON.stringify({
          jsonrpc: "2.0",
          id: 1,
          method: "initialize",
          params: {
            protocolVersion: "2025-06-18",
            capabilities: {},
            clientInfo: { name: "rarebird-connect-check", version: "1.0.0" },
          },
        }),
      });
      const data = await response.json();
      if (!response.ok || !data.result?.serverInfo) throw new Error();

      // Eight more, sequentially: concurrent requests would all inherit whichever one
      // was slowest and the bars would be a flat line.
      for (let i = 0; i < 8; i += 1) {
        const started = performance.now();
        try {
          const ping = await fetch(`/api/health`, { cache: "no-store" });
          if (!ping.ok) throw new Error("Health check failed");
          timings.push(Math.round(performance.now() - started));
        } catch {
          timings.push(0);
        }
        setBars([...timings]);
        await new Promise((resolve) => setTimeout(resolve, 70));
      }

      const good = timings.filter((ms) => ms > 0);
      const avg = good.length ? Math.round(good.reduce((a, b) => a + b, 0) / good.length) : 0;
      const worst = good.length ? Math.max(...good) : 0;
      setResult(
        good.length === 8
          ? `Reached ${data.result.serverInfo.name} · 8 of 8 round trips · ${avg} ms average, ${worst} ms worst. Rarebird is responding. Save the MCP connection in your assistant to start asking questions.`
          : `Reached ${data.result.serverInfo.name}, but ${8 - good.length} of 8 round trips failed. Try again shortly.`,
      );
    } catch {
      setResult("Could not reach the endpoint. Try again shortly.");
    } finally {
      setChecking(false);
    }
  }

  const active = OPTIONS.find((o) => o.id === selected) ?? OPTIONS[0];

  function selectMethod(id: OptionId) {
    setSelected(id);
    setResult("");
  }

  return <PublicPage active="/connect" className="rb-connect-page">
    <PageHero eyebrow="Connect" title={<>One connection.<br /><span>All Rarebird tools.</span></>}
      description="Add Rarebird once to your assistant to access news, research, prices, filings and market checks. Public access needs no Rarebird account or API key."
      actions={<><PageButton href="/docs/quickstart">Quickstart</PageButton><PageButton variant="secondary" href="/for-agents#tool-explorer">Try a request</PageButton></>} />

    <PageSection className="rb-connect-start" aria-label="Your MCP connection">
      <div>
        <TerminalPanel title="MCP server URL" action={<CopyButton text={`${API_BASE}/mcp`} label="Copy MCP connection URL" copiedLabel="MCP URL copied" />}>
          <pre className="rb-connect-url"><code>{API_BASE}/mcp</code></pre>
        </TerminalPanel>
        <p className="rb-connect-note">In your assistant’s settings, add a custom remote MCP server named Rarebird. Paste this URL into the server URL field, save, and enable its tools.</p>
      </div>
      <WorkflowRibbon label="Connect Rarebird to your assistant" steps={[
        { title: "Add a server", detail: "Open your assistant’s MCP settings.", icon: <Settings2 size={22} /> },
        { title: "Paste the URL", detail: "Name the connection Rarebird.", icon: <Cable size={22} /> },
        { title: "Enable the tools", detail: "Ask your first market question.", icon: <Check size={22} /> },
      ]} />
    </PageSection>

    <PageSection id="ways" aria-labelledby="connect-ways-title">
      <SectionHeading id="connect-ways-title" eyebrow="Developer integrations" title={<>Your workflow.<br /><span>Your way in.</span></>}
        description="Choose MCP when connecting an AI assistant. REST and tool schemas let developers use Rarebird inside their own applications. Every MCP tool is included in the single connection above." />
      <div className="rb-page-tabs" role="tablist" aria-label="Connection method" onKeyDown={event => {
        if (event.altKey || event.ctrlKey || event.metaKey || !["ArrowLeft", "ArrowRight", "Home", "End"].includes(event.key)) return;
        event.preventDefault();
        const current = OPTIONS.findIndex(option => option.id === selected);
        const next = event.key === "Home" ? 0 : event.key === "End" ? OPTIONS.length - 1 : (current + (event.key === "ArrowRight" ? 1 : -1) + OPTIONS.length) % OPTIONS.length;
        selectMethod(OPTIONS[next].id);
        event.currentTarget.querySelectorAll<HTMLButtonElement>('[role="tab"]')[next]?.focus();
      }}>
        {OPTIONS.map(option => <button key={option.id} type="button" role="tab" id={`connection-tab-${option.id}`} aria-label={option.title}
          aria-selected={selected === option.id} aria-controls="connection-panel" tabIndex={selected === option.id ? 0 : -1}
          onClick={() => selectMethod(option.id)}>{option.id === "mcp" ? "MCP" : option.id === "http" ? "REST" : "Tool calling"}</button>)}
      </div>
      <section id="connection-panel" role="tabpanel" aria-labelledby={`connection-tab-${selected}`} tabIndex={0}>
        <p className="rb-connect-method-note">{active.blurb}</p>
        <TerminalPanel title={active.title} id="connection-code" action={<CopyButton key={selected} text={snippet} label={selected === "mcp" ? "Copy MCP configuration" : "Copy code example"} />}>
          <pre key={selected} className="snippet-content" tabIndex={0} role="region" aria-label={`${active.title} code example`}><code>{snippet}</code></pre>
        </TerminalPanel>
      </section>
      <InsetPanel className="rb-connect-check" aria-busy={checking}>
        <div><h3>Check the connection.</h3><p id="connect-check-note">Checks the MCP handshake and eight health round trips. It does not connect your assistant or enable its tools.</p>
          <PageButton href="/docs/quickstart" variant="text">Need a walkthrough?</PageButton></div>
        <div>
          <button type="button" className="rb-page-button" onClick={verify} disabled={checking} aria-describedby="connect-check-note">{checking ? "Checking…" : "Check Rarebird service"}{!checking && <PixelArrowUpRight />}</button>
          {(bars.length > 0 || checking) && <div className="conn-bars" role="img" aria-label="Round trip latency, scaled to the slowest request in this check">
            {Array.from({ length: 8 }, (_, i) => {
              const ms = bars[i];
              const slowest = Math.max(...bars.filter(value => value > 0), 1);
              const height = ms === undefined ? 6 : ms === 0 ? 10 : Math.min(100, Math.max(22, (ms / slowest) * 100));
              return <span key={i} className={`conn-bar${ms === undefined ? " is-pending" : ms === 0 ? " is-failed" : ""}`} style={{ height: `${height}%` }} title={ms === undefined ? "waiting" : ms === 0 ? "failed" : `${ms} ms`} />;
            })}
          </div>}
          {result && <p className="rb-connect-result" role="status">{result}</p>}
        </div>
      </InsetPanel>
    </PageSection>

    <PageSection aria-labelledby="connect-next-title">
      <SectionHeading id="connect-next-title" eyebrow="Your first question" title={<>Then ask it<br /><span>something.</span></>}
        description="The first useful call is the smallest one: has this ticker moved since I last looked? An empty answer is a useful answer: nothing new was indexed in that window." />
      <div className="rb-connect-next-actions"><PageButton href="/docs/quickstart">Follow the quickstart</PageButton><PageButton variant="text" href="/docs">All the docs</PageButton></div>
    </PageSection>
  </PublicPage>;
}
