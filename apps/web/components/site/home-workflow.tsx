"use client";

import { useId, useRef, useState } from "react";
import { ArrowRight, ArrowUpRight, Bot, Braces, ChartNoAxesCombined, Check, Clock3, Cpu, Database, Fingerprint, Globe, MessageSquare, Newspaper, Radio, Search, ShieldCheck } from "lucide-react";

/** The center node is the engine hub in every workflow, so it always names TypeSafe AI. */
const ENGINE = "TypeSafe AI";

const WORKFLOWS = [
  {
    name: "Market screening", tab: "Screen", question: "Which stock and crypto moves deserve a closer look?", href: "/docs/connect#market-spotlight", action: "Explore market spotlight",
    steps: [
      { title: "Read market data", icon: ChartNoAxesCombined, detail: "Start with identified stock prices, observation times and feed coverage. The current screener compares supported US equities with SPY." },
      { title: "Check the inputs", icon: Fingerprint, detail: "Require sufficient market history and usable data. Warming, stale or missing inputs remain explicit holds—not fabricated signals." },
      { title: "Score attention", icon: Cpu, detail: "Combine measured five-minute stock or one-hour crypto moves with stored TypeSafe relevance, novelty, materiality and favorable/adverse context. Price-only moves remain visible; Jev does not invent price changes." },
      { title: "Inspect the evidence", icon: ShieldCheck, detail: "Read the setup's measurements and supporting context. Nearby news is evidence to investigate, not proof that a headline caused the move." },
      { title: "Check validity", icon: Clock3, detail: "Inspect status, version and expiration before downstream use. Retain setup IDs to track lifecycle changes. An expired setup is not a current opportunity." },
    ],
    inputs: [{ title: "Market data", icon: ChartNoAxesCombined }, { title: "Input checks", icon: Check }, { title: "Setup expiry", icon: Clock3 }],
  },
  {
    name: "Market research", tab: "Research", question: "What changed in the market, and what should I investigate?", href: "/app/stocks", action: "Explore the markets",
    steps: [
      { title: "Choose an asset", icon: Search, detail: "Explore a stock or coin. Start with its exact identity and the coverage available from each provider." },
      { title: "Read the reporting", icon: Newspaper, detail: "Follow original headlines, source links, publisher names and publication times. Keep reporting separate from model interpretation." },
      { title: "Read scored context", icon: ChartNoAxesCombined, detail: "Put news beside available price observations and screening evidence. A headline near a price move does not establish its cause. The semantic engine does not infer a future price from these observations." },
      { title: "Check the sources", icon: Fingerprint, detail: "Inspect the provider, observation time and any data holds. A missing reading is different from a quiet market." },
      { title: "Look closer", icon: Globe, detail: "Continue in the stock or crypto workspace. Market measurements remain separate from TypeSafe semantic judgments." },
    ],
    inputs: [{ title: "Market data", icon: ChartNoAxesCombined }, { title: "Source links", icon: Globe }, { title: "Coverage", icon: Clock3 }],
  },
  {
    name: "Agent workflow", tab: "Connect", question: "How can my agent consume market intelligence programmatically?", href: "/docs/quickstart", action: "Connect your agent",
    steps: [
      { title: "Ask your agent", icon: Bot, detail: "Connect the remote MCP server in a compatible assistant. Public news and market reads require no account key." },
      { title: "Resolve the asset", icon: Fingerprint, detail: "Find a supported beat_id before reading evidence. Clarify symbols shared by a company and a coin." },
      { title: "Read scored feeds", icon: Database, detail: "Call rarebird_scored_feed over MCP to retrieve original reports and TypeSafe judgments, or rarebird_spotlight for measured gainers and losers with scored context. The same results are available over REST; reads never invoke Jev." },
      { title: "Validate the response", icon: Braces, detail: "Use the endpoint's schema to inspect evidence, freshness and uncertainty. For stock setups, check status and expiry. Structured output is a contract—not a guarantee that an inference is correct." },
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
              <button type="button" aria-label={index === 2 ? `Step 3 of ${workflow.steps.length}: ${item.title} — the ${ENGINE} engine hub` : `Step ${index + 1} of ${workflow.steps.length}: ${item.title}`} aria-pressed={step === index} aria-controls={`${id}-detail`} onClick={() => setStep(index)}>
                <span className="rb-home-node-icon"><item.icon size={25} strokeWidth={1.5} aria-hidden="true" />{index === 2 && <span className="rb-home-engine-name"><b>{ENGINE}</b></span>}</span>
                <span className="rb-home-node-title">{item.title}{index === 2 && <small className="rb-home-engine-mobile">{ENGINE}</small>}</span>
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
