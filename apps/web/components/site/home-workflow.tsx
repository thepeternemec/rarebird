"use client";

import { useId, useRef, useState } from "react";
import { ArrowRight, ArrowUpRight, Bot, Braces, ChartNoAxesCombined, Clock3, Cpu, Database, Fingerprint, Globe, MessageSquare, Newspaper, Radio, Search, ShieldCheck } from "lucide-react";

/** The center node is the engine hub in every workflow, so it always names TypeSafe AI. */
const ENGINE = "TypeSafe AI";

const WORKFLOWS = [
  {
    name: "Market screening", tab: "Screen", question: "Which stock and crypto moves deserve a closer look?", href: "/app/stocks", action: "Explore market attention",
    steps: [
      { title: "Read market data", icon: ChartNoAxesCombined, detail: "Observe numeric price movement, volume, volatility and liquidity where available. Keep the asset identity, observation times and coverage gaps attached." },
      { title: "Link the news", icon: Newspaper, detail: "Attach source-linked reporting for the same asset and group duplicate reports. Nearby news adds context; it does not prove what caused a move." },
      { title: "Score attention", icon: Cpu, detail: "Jev assesses measured market evidence and linked news together for each asset. Moves without matching news remain visible, with uncertainty and coverage limits." },
      { title: "Rank findings", icon: ShieldCheck, detail: "Publish ranked, expiring findings with what changed, why it deserves attention and what would invalidate the assessment. Attention scores are not price forecasts." },
      { title: "Check validity", icon: Clock3, detail: "Check status, coverage and expiry before using a finding. Missing or stale evidence is not a quiet-market claim, and an expired finding is not current." },
    ],
    inputs: [{ title: "Market data", icon: ChartNoAxesCombined }, { title: "Linked news", icon: Newspaper }, { title: "Coverage + expiry", icon: Clock3 }],
  },
  {
    name: "Market research", tab: "Research", question: "What changed in the market, and what should I investigate?", href: "/app/stocks", action: "Explore the markets",
    steps: [
      { title: "Choose an asset", icon: Search, detail: "Open a stock or coin in the app. Start with its exact identity and the available market and news coverage." },
      { title: "Explore findings", icon: Newspaper, detail: "Explore stored attention findings, measured moves and original reporting. Follow source links and keep observation and publication times in view." },
      { title: "Read assessments", icon: Database, detail: "ASK RAREBIRD lives only inside the app. It explains the same stored asset-level Jev assessments shown in the workspace; reading or asking does not call a writing model." },
      { title: "Check the sources", icon: Fingerprint, detail: "Inspect what changed, why now and what would invalidate the finding. Distinguish measured evidence from Jev's assessment; a nearby headline does not establish cause." },
      { title: "Look closer", icon: Globe, detail: "Check expiry, uncertainty and missing coverage before deciding what to investigate next. A stored finding is a starting point, not a trade recommendation." },
    ],
    inputs: [{ title: "Stored findings", icon: Database }, { title: "Source links", icon: Globe }, { title: "Coverage", icon: Clock3 }],
  },
  {
    name: "Agent workflow", tab: "Connect", question: "How can my agent consume market intelligence programmatically?", href: "/docs/quickstart", action: "Connect your agent",
    steps: [
      { title: "Connect your agent", icon: Bot, detail: "Connect the remote MCP server in a compatible assistant, or use REST. Public attention reads require no account key." },
      { title: "Resolve the asset", icon: Fingerprint, detail: "Find a supported beat_id to narrow the read, or choose stocks or crypto. Clarify symbols shared by a company and a coin." },
      { title: "Read shared attention", icon: Database, detail: "Call rarebird_attention over MCP or GET /api/v2/attention over REST. Both return the exact same persisted asset-level Jev assessments as the workspace. Reads never invoke a model." },
      { title: "Validate the response", icon: Braces, detail: "Keep assessment IDs, evidence and Jev provenance. Check status, coverage, feed valid_until and assessment expires_at; structured output does not make an assessment certain." },
      { title: "Recheck when needed", icon: Radio, detail: "Read again during an authorized task and compare assessment IDs and expiry. Connecting MCP does not start collection, notifications or trading." },
    ],
    inputs: [{ title: "MCP + REST", icon: Braces }, { title: "Same assessments", icon: Database }, { title: "Expiry", icon: Clock3 }],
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
      <p className="rb-home-demo-note">Illustrative workflow, not live market data. Reads reuse stored assessments. Select a step to look inside.</p>
    </div>
  </div>;
}
