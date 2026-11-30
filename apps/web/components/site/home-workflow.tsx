"use client";

import { useId, useState } from "react";
import { ArrowRight, ArrowUpRight, AudioLines, BookOpen, Bot, Braces, ChartNoAxesCombined, Check, Database, Fingerprint, Globe, Newspaper, Radio, ScanLine, Search } from "lucide-react";

const WORKFLOWS = [
  {
    name: "Stock research", question: "What is happening with this stock?", href: "/app/stocks", action: "Explore stocks",
    steps: [
      { title: "Read the reporting", icon: Newspaper, detail: "Start with original headline links, named publishers and publication times. The full article stays with its publisher." },
      { title: "Resolve the stock", icon: Fingerprint, detail: "Match the company to its catalog identity. A shared ticker is not enough to identify the right asset." },
      { title: "Add market context", icon: ScanLine, detail: "Put the reporting beside available price measurements and screening checks. A headline near a price move does not establish its cause." },
      { title: "Inspect the evidence", icon: Search, detail: "See the source, measurement time and any data holds before interpreting a setup. Missing data stays missing." },
      { title: "Take a closer look", icon: ChartNoAxesCombined, detail: "Open the stock workspace to investigate. Follow any setup's lifecycle and recorded outcomes. Rarebird does not place orders." },
    ],
    inputs: [{ title: "Source links", icon: Globe }, { title: "Price observations", icon: ChartNoAxesCombined }, { title: "Screening checks", icon: Check }],
  },
  {
    name: "Crypto research", question: "Put this coin's move in context.", href: "/app/crypto", action: "Explore crypto",
    steps: [
      { title: "Explore a coin", icon: Globe, detail: "Browse the crypto market view or search the catalog. Check which assets and observations the source actually covers." },
      { title: "Check its identity", icon: Fingerprint, detail: "Distinguish a coin from a company with the same ticker. Contract lookups use an explicit chain and address." },
      { title: "Bring sources together", icon: ScanLine, detail: "Investigate price observations and related reporting together. Coverage and freshness can differ between sources." },
      { title: "Read the context", icon: BookOpen, detail: "Keep publisher links and observation timestamps with the evidence. Missing prices cannot establish a market reaction." },
      { title: "Keep investigating", icon: Search, detail: "Open the crypto workspace for the available evidence. The S&P 500 setup detector does not run on coins." },
    ],
    inputs: [{ title: "Coin identity", icon: Fingerprint }, { title: "Market data", icon: ChartNoAxesCombined }, { title: "Original reporting", icon: Newspaper }],
  },
  {
    name: "Agent workflow", question: "Give my agent the evidence, not just a number.", href: "/docs/quickstart", action: "Connect your agent",
    steps: [
      { title: "Ask your agent", icon: Bot, detail: "Connect the remote MCP server in a compatible client, or use REST directly. Public reads need no account key." },
      { title: "Find the asset", icon: Fingerprint, detail: "Use rarebird_topics to find a beat_id. Clarify ambiguous identities before requesting evidence." },
      { title: "Read Rarebird", icon: ScanLine, detail: "Read source-linked feeds or make an explicit research request. Stored feed reads do not start collection or place trades." },
      { title: "Return the sources", icon: Braces, detail: "Get structured records with source links, timestamps and freshness. The agent should cite the evidence and explain what is missing." },
      { title: "Follow what changed", icon: Radio, detail: "Keep the returned cursor for the next authorized read. MCP does not subscribe the agent to notifications; webhook delivery requires operator configuration." },
    ],
    inputs: [{ title: "MCP + REST", icon: Braces }, { title: "Stored evidence", icon: Database }, { title: "Change cursors", icon: Radio }],
  },
];

export default function HomeWorkflow() {
  const [selected, setSelected] = useState(0);
  const [step, setStep] = useState(2);
  const id = useId();
  const workflow = WORKFLOWS[selected];

  return <div className="rb-home-workflow" aria-label="Explore how Rarebird works">
    <div className="rb-home-workflow-tabs" role="tablist" aria-label="Example workflows">
      {WORKFLOWS.map((item, index) => <button key={item.name} type="button" role="tab" id={`${id}-tab-${index}`} aria-selected={index === selected} aria-controls={`${id}-panel`} tabIndex={index === selected ? 0 : -1}
        onClick={() => { setSelected(index); setStep(2); }} onKeyDown={event => {
          if (!["ArrowLeft", "ArrowRight", "Home", "End"].includes(event.key)) return;
          event.preventDefault();
          const next = event.key === "Home" ? 0 : event.key === "End" ? WORKFLOWS.length - 1 : (selected + (event.key === "ArrowRight" ? 1 : -1) + WORKFLOWS.length) % WORKFLOWS.length;
          setSelected(next); setStep(2);
          document.getElementById(`${id}-tab-${next}`)?.focus();
        }}>{item.name}</button>)}
    </div>
    <div id={`${id}-panel`} role="tabpanel" aria-labelledby={`${id}-tab-${selected}`}>
      <p className="rb-home-workflow-prompt"><AudioLines size={16} aria-hidden="true" />{workflow.question}</p>
      <div className="rb-home-workflow-canvas">
        <svg className="rb-home-wires" viewBox="0 0 1100 350" fill="none" preserveAspectRatio="none" aria-hidden="true">
          <path d="M110 145 C200 145 180 65 300 65 S385 145 550 145 H990" />
          <path className="rb-home-wire-input" d="M340 295 C340 225 550 250 550 145 M550 295 V145 M760 295 C760 225 550 250 550 145" />
        </svg>
        <ol className="rb-home-nodes">
          {workflow.steps.map((item, index) => <li key={item.title} className={`rb-home-node rb-home-node-${index}`}>
            <button type="button" aria-pressed={step === index} aria-controls={`${id}-detail`} onClick={() => setStep(index)}>
              <span className="rb-home-node-icon"><item.icon size={index === 2 ? 34 : 28} strokeWidth={1.5} aria-hidden="true" />{index === 2 && <b>Rarebird</b>}</span>
              <span className="rb-home-node-title">{item.title}</span>
            </button>
          </li>)}
        </ol>
        <div className="rb-home-workflow-inputs">{workflow.inputs.map(input => <div key={input.title}><span><input.icon size={24} strokeWidth={1.5} aria-hidden="true" /></span><small>{input.title}</small></div>)}</div>
      </div>
      <div className="rb-home-workflow-detail" id={`${id}-detail`}>
        <div aria-live="polite" aria-atomic="true"><span className="rb-home-step">0{step + 1} <ArrowRight size={13} /></span><p><strong>{workflow.steps[step].title}.</strong> {workflow.steps[step].detail}</p></div>
        <a href={workflow.href}>{workflow.action}<ArrowUpRight size={15} /></a>
      </div>
      <p className="rb-home-demo-note">Illustrative workflow, not live market data. Select a step to look inside.</p>
    </div>
  </div>;
}
