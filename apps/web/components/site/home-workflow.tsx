"use client";

import { useId, useRef, useState } from "react";
import { ArrowRight, ArrowUpRight, Bot, Braces, ChartNoAxesCombined, Check, Clock3, Cpu, Database, Fingerprint, Globe, MessageSquare, Newspaper, Radio, Search, ShieldCheck } from "lucide-react";

const WORKFLOWS = [
  {
    name: "Event flow", tab: "Events", question: "Which reports describe the same event, and which are duplicates?", href: "/app", action: "Open the event flow", engine: "TypeSafe AI",
    steps: [
      { title: "Collect the sources", icon: Newspaper, detail: "Preserve each original headline, publisher, link and publication time. Retrieval from an asset feed is a candidate mapping, not proof of identity." },
      { title: "Map exact topics", icon: Fingerprint, detail: "TypeSafe judges asset identity and market relevance separately. Ambiguous names and uncertain mappings remain inspectable." },
      { title: "Connect with TypeSafe AI", icon: Cpu, detail: "Inspect separate same-event and duplicate probabilities for each assessed report pair. Related reporting is not necessarily repeated reporting or independent corroboration." },
      { title: "Read event groups", icon: ShieldCheck, detail: "Open persisted event candidates across topics. Reads do not run a model; bounded processing requires explicit operator configuration." },
      { title: "Trace every judgment", icon: ChartNoAxesCombined, detail: "Expand original sources, mapping probabilities, scored times and provenance. Missing scores remain unscored—not zero—and stale or failed processing stays visible." },
    ],
    inputs: [{ title: "Original sources", icon: Newspaper }, { title: "Exact topics", icon: Check }, { title: "Scoring provenance", icon: Clock3 }],
  },
  {
    name: "Market research", tab: "Research", question: "What changed in the market, and what should I investigate?", href: "/app/stocks", action: "Explore the markets", engine: "TypeSafe AI",
    steps: [
      { title: "Choose an asset", icon: Search, detail: "Explore a stock or coin. Start with its exact identity and the coverage available from each provider." },
      { title: "Read the reporting", icon: Newspaper, detail: "Follow original headlines, source links, publisher names and publication times. Keep reporting separate from model interpretation." },
      { title: "Add market context", icon: ChartNoAxesCombined, detail: "Put news beside available price observations and screening evidence. A headline near a price move does not establish its cause. The semantic engine does not infer a future price from these observations." },
      { title: "Check the sources", icon: Fingerprint, detail: "Inspect the provider, observation time and any data holds. A missing reading is different from a quiet market." },
      { title: "Look closer", icon: Globe, detail: "Continue in the stock or crypto workspace. Market measurements remain separate from TypeSafe semantic judgments." },
    ],
    inputs: [{ title: "Market data", icon: ChartNoAxesCombined }, { title: "Source links", icon: Globe }, { title: "Coverage", icon: Clock3 }],
  },
  {
    name: "Agent workflow", tab: "Connect", question: "Ask a question in the app or bring the same evidence to my agent.", href: "/docs/quickstart", action: "Connect your agent", engine: "TypeSafe AI",
    steps: [
      { title: "Ask your agent", icon: Bot, detail: "Connect the remote MCP server in a compatible assistant. Public news and market reads require no account key." },
      { title: "Resolve the asset", icon: Fingerprint, detail: "Find a supported beat_id before reading evidence. Clarify symbols shared by a company and a coin." },
      { title: "Read the evidence", icon: Database, detail: "Retrieve source-linked reporting and available market observations over MCP or REST. The asset engine provides headline identity and relevance through an explicit REST request. GET evidence reads do not invoke a model." },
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
