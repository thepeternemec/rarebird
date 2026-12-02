"use client";

import { useId, useRef, useState } from "react";
import { ArrowRight, ArrowUpRight, Bot, Braces, ChartNoAxesCombined, Check, Clock3, Cpu, Database, Fingerprint, Globe, MessageSquare, Newspaper, Radio, Search, ShieldCheck } from "lucide-react";

const WORKFLOWS = [
  {
    name: "Event prediction", tab: "Predict", question: "Will NVIDIA raise its revenue guidance in the next 30 days?", href: "/docs/connect#jev-predictions", action: "Explore the prediction API", engine: "TypeSafe AI",
    steps: [
      { title: "Define a question", icon: MessageSquare, detail: "Choose one observable future event. Set a deadline and describe what would count as a yes or a no." },
      { title: "Collect the evidence", icon: Newspaper, detail: "Start with real-world news feeds. Read fresh, asset-qualified headlines with source links, publisher names and publication times. Full articles remain with their publishers." },
      { title: "Evaluate with TypeSafe AI", icon: Cpu, detail: "The experimental Jev REST integration asks TypeSafe AI to evaluate the question against the collected headlines and return a typed probability. This is an experimental model estimate, with uncertainty kept visible—not a verified fact about the future." },
      { title: "Check the conditions", icon: ShieldCheck, detail: "The code checks question eligibility and evidence relevance. Missing, stale or unrelated evidence produces no published estimate." },
      { title: "Inspect the estimate", icon: ChartNoAxesCombined, detail: "Read the experimental probability with the source links, timestamps and exact forecast window. The app and agent prediction experience is planned, as are outcome tracking and calibration evaluation." },
    ],
    inputs: [{ title: "Fresh headlines", icon: Newspaper }, { title: "Yes/no criteria", icon: Check }, { title: "Fixed deadline", icon: Clock3 }],
  },
  {
    name: "Market research", tab: "Research", question: "What changed in the market, and what should I investigate?", href: "/app/stocks", action: "Explore the markets", engine: "TypeSafe AI",
    steps: [
      { title: "Choose an asset", icon: Search, detail: "Explore a stock or coin. Start with its exact identity and the coverage available from each provider." },
      { title: "Read the reporting", icon: Newspaper, detail: "Follow original headlines, source links, publisher names and publication times. Keep reporting separate from model interpretation." },
      { title: "Add market context", icon: ChartNoAxesCombined, detail: "Put news beside available price observations and screening evidence. A headline near a price move does not establish its cause. Market measurements are not yet part of the Jev request." },
      { title: "Check the sources", icon: Fingerprint, detail: "Inspect the provider, observation time and any data holds. A missing reading is different from a quiet market." },
      { title: "Look closer", icon: Globe, detail: "Continue in the stock or crypto workspace. Research and deterministic screening remain separate from Jev event estimates." },
    ],
    inputs: [{ title: "Market data", icon: ChartNoAxesCombined }, { title: "Source links", icon: Globe }, { title: "Coverage", icon: Clock3 }],
  },
  {
    name: "Agent workflow", tab: "Connect", question: "Ask a question in the app or bring the same evidence to my agent.", href: "/docs/quickstart", action: "Connect your agent", engine: "TypeSafe AI",
    steps: [
      { title: "Ask your agent", icon: Bot, detail: "Connect the remote MCP server in a compatible assistant. Public news and market reads require no account key." },
      { title: "Resolve the asset", icon: Fingerprint, detail: "Find a supported beat_id before reading evidence. Clarify symbols shared by a company and a coin." },
      { title: "Read the evidence", icon: Database, detail: "Retrieve source-linked reporting and available market observations over MCP or REST. Research is available today. Predictions use a separate explicit REST request; app and MCP prediction interfaces are planned." },
      { title: "Keep the sources", icon: Braces, detail: "Return structured evidence with source links, timestamps and freshness. Keep reported facts separate from model estimates." },
      { title: "Follow the changes", icon: Radio, detail: "Keep the returned cursor for a later authorized read. Connecting MCP does not create a notification subscription." },
    ],
    inputs: [{ title: "MCP + REST", icon: Braces }, { title: "Source evidence", icon: Database }, { title: "Change cursors", icon: Radio }],
  },
];

export default function HomeWorkflow() {
  const [selected, setSelected] = useState(0);
  const [step, setStep] = useState(2);
  const tabs = useRef<Array<HTMLButtonElement | null>>([]);
  const id = useId();
  const workflow = WORKFLOWS[selected]!;

  function selectWorkflow(index: number) {
    setSelected(index);
    setStep(2);
  }

  return <div className="rb-home-workflow" id="how-it-works" aria-label="Explore how Rarebird works">
    <div className="rb-home-workflow-tabs" role="tablist" aria-label="Example workflows">
      {WORKFLOWS.map((item, index) => <button key={item.name} ref={node => { tabs.current[index] = node; }} type="button" role="tab" id={`${id}-tab-${index}`} aria-label={item.name} aria-selected={index === selected} aria-controls={`${id}-panel`} tabIndex={index === selected ? 0 : -1}
        onClick={() => selectWorkflow(index)} onKeyDown={event => {
          if (!["ArrowLeft", "ArrowRight", "Home", "End"].includes(event.key)) return;
          event.preventDefault();
          const next = event.key === "Home" ? 0 : event.key === "End" ? WORKFLOWS.length - 1 : (index + (event.key === "ArrowRight" ? 1 : -1) + WORKFLOWS.length) % WORKFLOWS.length;
          selectWorkflow(next);
          tabs.current[next]?.focus();
        }}>{item.tab}<ArrowUpRight size={13} aria-hidden="true" /></button>)}
    </div>
    <div id={`${id}-panel`} role="tabpanel" aria-labelledby={`${id}-tab-${selected}`} tabIndex={0}>
      <div className="rb-home-workflow-diagram">
        <p className="rb-home-workflow-prompt"><MessageSquare size={15} aria-hidden="true" /><span>{workflow.question}</span></p>
        <div className="rb-home-workflow-canvas">
          <svg className="rb-home-wires" viewBox="0 0 600 356" fill="none" preserveAspectRatio="none" aria-hidden="true">
            <path d="M54 124C96 124 108 44 156 44S252 124 300 124H552" />
            <path className="rb-home-wire-input" d="M210 258C210 220 300 234 300 124M300 258V124M390 258C390 220 300 234 300 124" />
            <path className="rb-home-flow-trace" d="M54 124C96 124 108 44 156 44S252 124 300 124H552" />
            <circle className="rb-home-pulse rb-home-pulse-1" />
            <circle className="rb-home-pulse rb-home-pulse-2" />
          </svg>
          <ol className="rb-home-nodes">
            {workflow.steps.map((item, index) => <li key={item.title} className={`rb-home-node rb-home-node-${index}`}>
              <button type="button" aria-label={`Step ${index + 1} of ${workflow.steps.length}: ${item.title}`} aria-pressed={step === index} aria-controls={`${id}-detail`} onClick={() => setStep(index)}>
                <span className="rb-home-node-icon"><item.icon size={25} strokeWidth={1.5} aria-hidden="true" />{index === 2 && <span className="rb-home-engine-name"><b>{workflow.engine}</b></span>}</span>
                <span className="rb-home-node-title">{item.title}</span>
              </button>
            </li>)}
          </ol>
          <div className="rb-home-workflow-inputs">{workflow.inputs.map(input => <div key={input.title}><span><input.icon size={18} strokeWidth={1.5} aria-hidden="true" /></span><small>{input.title}</small></div>)}</div>
        </div>
      </div>
      <div className="rb-home-workflow-detail" id={`${id}-detail`}>
        <div aria-live="polite" aria-atomic="true"><span className="rb-home-step">0{step + 1} <ArrowRight size={14} aria-hidden="true" /></span><p><strong>{workflow.steps[step]!.title}.</strong> {workflow.steps[step]!.detail}</p></div>
        <a className="rb-home-text-link" href={workflow.href}>{workflow.action}<ArrowUpRight size={15} aria-hidden="true" /></a>
      </div>
      <p className="rb-home-demo-note">Illustrative workflow, not live market data or an evaluated forecast. Select a step to look inside.</p>
    </div>
  </div>;
}
