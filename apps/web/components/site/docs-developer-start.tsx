"use client";

import { useId, useRef, useState } from "react";
import CopyButton from "./copy-button";
import { InsetPanel, PageButton, TerminalPanel } from "./public-page";
import { RAREBIRD_API_URL } from "./connection-details";

const EXAMPLES = [
  {
    id: "curl", label: "cURL", language: "Bash", title: "Ask a research question",
    code: `curl --fail-with-body "https://www.rarebird.network/api/v3/research" \\
  -H "Content-Type: application/json" \\
  -d '{"question":"What changed with NVIDIA?"}'`,
  },
  {
    id: "javascript", label: "JavaScript", language: "JavaScript", title: "Ask a research question",
    code: `const response = await fetch(
  "https://www.rarebird.network/api/v3/research",
  {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ question: "What changed with NVIDIA?" })
  }
);
if (!response.ok) {
  throw new Error(\`Rarebird: HTTP \${response.status}\`);
}
const research = await response.json();
console.log(research);`,
  },
  {
    id: "catalog", label: "Find an asset", language: "Bash", title: "Search the supported catalog",
    code: `curl --fail-with-body --get "https://www.rarebird.network/api/v3/search" \\
  --data-urlencode "query=bitcoin" \\
  --data-urlencode "limit=5"`,
  },
] as const;

export default function DocsDeveloperStart() {
  const [selected, setSelected] = useState(0);
  const tabs = useRef<(HTMLButtonElement | null)[]>([]);
  const id = useId();
  const example = EXAMPLES[selected];

  return <InsetPanel className="docs-developer-start">
    <div className="docs-rest-base"><span>REST API base URL</span><code>{RAREBIRD_API_URL}</code></div>
    <div className="rb-page-tabs docs-example-tabs" role="tablist" aria-label="Integration example" onKeyDown={event => {
      let next = selected;
      if (event.key === "ArrowRight") next = (selected + 1) % EXAMPLES.length;
      else if (event.key === "ArrowLeft") next = (selected + EXAMPLES.length - 1) % EXAMPLES.length;
      else if (event.key === "Home") next = 0;
      else if (event.key === "End") next = EXAMPLES.length - 1;
      else return;
      event.preventDefault();
      setSelected(next);
      tabs.current[next]?.focus();
    }}>
      {EXAMPLES.map((item, index) => <button key={item.id} ref={node => { tabs.current[index] = node; }} type="button" role="tab" id={`${id}-${item.id}`} aria-selected={index === selected} aria-controls={`${id}-panel`} tabIndex={index === selected ? 0 : -1} onClick={() => setSelected(index)}>{item.label}</button>)}
    </div>
    <TerminalPanel
      className="docs-code docs-example-panel"
      role="tabpanel"
      id={`${id}-panel`}
      aria-labelledby={`${id}-${example.id}`}
      title={example.title}
      action={<CopyButton key={example.id} text={example.code} label="Copy request" />}
    >
      <pre key={example.id} tabIndex={0} aria-label={`${example.language} integration example`}><code>{example.code}</code></pre>
    </TerminalPanel>
    <div className="docs-example-next">
      <p>Research returns coverage, evidence and an answer when available. Use <code>/v3/asset?asset=AAPL</code> for price, useful news and attention, or <code>/v3/feed?asset=AAPL</code> for accepted evidence and cursor follow-ups.</p>
      <PageButton href="#read-responses" variant="text">Understand the response</PageButton>
    </div>
  </InsetPanel>;
}
