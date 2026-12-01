"use client";

import { useEffect, useRef, useState } from "react";
import { ArrowUpRight, CircleDot, FileText, Play, ScanLine, Terminal } from "lucide-react";
import CopyButton from "@/components/site/copy-button";
import { InsetPanel, PageSection, SectionHeading, TerminalPanel } from "@/components/site/public-page";

const examples = [
  {
    id: "setups",
    title: "Stock setups",
    scope: "Current screener results",
    icon: ScanLine,
    tool: "rarebird_stock_screener",
    args: { limit: 3 },
    path: "/api/v2/stock-screener?limit=3",
    fields: [["status", "Whether the screener can check for setups"], ["source", "Feed coverage and last scan time"], ["active", "Current setups, with a reason and expiry"]],
  },
  {
    id: "news",
    title: "News signals",
    scope: "Latest stock developments",
    icon: Terminal,
    tool: "rarebird_discovery",
    args: { asset: "equity", limit: 3 },
    path: "/api/v2/discovery?asset=equity&limit=3",
    fields: [["events", "Developments and affected tickers"], ["evidence", "Original source links and publication times"], ["coverage", "What was checked and when"]],
  },
  {
    id: "filings",
    title: "SEC filings",
    scope: "NVIDIA disclosures",
    icon: FileText,
    tool: "rarebird_catalysts",
    args: { beat_id: "b_bb964843350e", limit: 3 },
    path: "/api/v2/catalysts?beat_id=b_bb964843350e&limit=3",
    fields: [["items", "Recent qualifying SEC disclosures"], ["coverage", "Issuer and last source check"], ["snapshot", "Filed documents and reported comparisons"]],
  },
  {
    id: "prices",
    title: "Crypto prices",
    scope: "Bitcoin and Ethereum",
    icon: CircleDot,
    tool: "rarebird_prices",
    args: { ids: ["bitcoin", "ethereum"] },
    path: "/api/v2/prices?ids=bitcoin,ethereum",
    fields: [["data.assets", "USD prices, 24-hour changes and volume"], ["observed_at", "Time of each price observation"], ["freshness", "Age and source status"]],
  },
] as const;

type Example = (typeof examples)[number];
type Transport = "MCP" | "REST";
type Preview = { status: "loading" | "error" } | { status: "ready"; body: string; code: number; ok: boolean };

function ExampleCall({ example, transport, origin }: { example: Example; transport: Transport; origin: string }) {
  const [preview, setPreview] = useState<Preview>();
  const active = useRef<AbortController>(null);
  const url = origin + example.path;
  const request = transport === "MCP"
    ? JSON.stringify({ jsonrpc: "2.0", id: 1, method: "tools/call", params: { name: example.tool, arguments: example.args } }, null, 2)
    : "curl -sS -i '" + url + "'";

  useEffect(() => () => active.current?.abort(), []);

  async function run() {
    active.current?.abort();
    const controller = new AbortController();
    active.current = controller;
    setPreview({ status: "loading" });
    const timer = window.setTimeout(() => controller.abort("timeout"), 12_000);
    try {
      // A sample is always one explicit public GET, even when displaying MCP syntax.
      const response = await fetch(example.path, { signal: controller.signal, cache: "no-store" });
      const body = await response.text();
      let formatted = body;
      try {
        formatted = JSON.stringify(JSON.parse(body), null, 2) ?? body;
      } catch {
        // Preserve non-JSON error responses instead of hiding their payload.
      }
      if (!controller.signal.aborted && active.current === controller) {
        setPreview({ status: "ready", body: formatted, code: response.status, ok: response.ok });
      }
    } catch {
      if (active.current === controller && (!controller.signal.aborted || controller.signal.reason === "timeout")) setPreview({ status: "error" });
    } finally {
      window.clearTimeout(timer);
    }
  }

  return <>
    <div className="rb-agent-trace">
      <TerminalPanel title={transport === "MCP" ? "MCP · tool call" : "REST · HTTP request"} action={<CopyButton key={transport} text={request} label="Copy request" />}>
        <pre className="rb-agent-code" tabIndex={0} role="region" aria-label={transport + " request code"}><code>{request}</code></pre>
        <div className="rb-agent-run-row">
          <button className="rb-page-button rb-page-button--primary" type="button" onClick={() => void run()} disabled={preview?.status === "loading"}>
            <Play size={14} aria-hidden="true" /> {preview?.status === "loading" ? "Reading Rarebird…" : "Run REST sample"}
          </button>
        </div>
      </TerminalPanel>
      <TerminalPanel
        title={preview?.status === "ready" ? "Live response · full body" : "Response fields"}
        action={preview?.status === "ready" ? <span className={"rb-agent-http" + (preview.ok ? "" : " is-unavailable")}>HTTP {preview.code}</span> : undefined}
      >
        {preview?.status === "ready"
          ? <pre className="rb-agent-code" tabIndex={0} role="region" aria-label="Live response body"><code>{preview.body || "(Empty response body)"}</code></pre>
          : <dl className="rb-agent-fields">{example.fields.map(([field, description]) => <div key={field}><dt>{field}</dt><dd>{description}</dd></div>)}</dl>}
        <div className="rb-agent-run-row"><a href={url} target="_blank" rel="noreferrer">Open raw JSON <ArrowUpRight size={14} aria-hidden="true" /></a></div>
      </TerminalPanel>
    </div>
    <p className="rb-agent-request-status" role="status">
      {preview?.status === "loading" ? "Reading one public REST response…"
        : preview?.status === "error" ? "The sample could not be read. No complete response is available. You can try again."
        : preview?.status === "ready" ? preview.ok
          ? "Public REST request completed. Read the response status, holds and freshness before using its data."
          : `Rarebird returned HTTP ${preview.code}. The returned body is shown above; an unavailable response is not a successful result.`
        : "Nothing runs until you choose Run REST sample. The button sends one read-only REST GET, whichever request format is selected."}
    </p>
  </>;
}

export default function AgentCallExplorer({ origin }: { origin: string }) {
  const [example, setExample] = useState<Example>(examples[0]);
  const [transport, setTransport] = useState<Transport>("MCP");
  return <PageSection id="tool-explorer" aria-labelledby="agent-explorer-title" className="rb-agent-explorer">
    <SectionHeading
      eyebrow="Public reads · No API key"
      id="agent-explorer-title"
      title={<>The request.<br />The evidence behind it.</>}
      description="Choose a dataset, inspect the call and make a real request. Samples do not generate research, start collection or consume provider credits."
      align="center"
    />
    <InsetPanel className="rb-agent-console">
      <div className="rb-agent-examples" role="group" aria-label="Example dataset">
        {examples.map(option => {
          const Icon = option.icon;
          return <button type="button" key={option.id} aria-pressed={option.id === example.id} onClick={() => setExample(option)}>
            <Icon size={18} aria-hidden="true" />
            <span><strong>{option.title}</strong><small>{option.scope}</small></span>
          </button>;
        })}
      </div>
      <div className="rb-agent-console-head">
        <strong>{example.scope}</strong>
        <div className="rb-agent-transport" role="group" aria-label="Request format">
          {(["MCP", "REST"] as const).map(value => <button type="button" key={value} aria-pressed={value === transport} onClick={() => setTransport(value)}>{value}</button>)}
        </div>
      </div>
      <ExampleCall key={example.id} example={example} transport={transport} origin={origin} />
    </InsetPanel>
  </PageSection>;
}
