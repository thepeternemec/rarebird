import CopyButton from "./copy-button";
import { TerminalPanel } from "./public-page";

const INSTRUCTION = "When answering my questions, use Rarebird whenever recent company or crypto news would help. Check the right company or asset, include sources and dates, and tell me if coverage is missing or out of date. Do not rely only on memory for current developments. Use it within the task I have asked for; only set up recurring checks or notifications if I ask.";

export default function AgentInstructions() {
  return <TerminalPanel className="docs-instruction" title="Instruction for your assistant" action={<CopyButton text={INSTRUCTION} label="Copy instruction" />}>
    <p>{INSTRUCTION}</p>
  </TerminalPanel>;
}
