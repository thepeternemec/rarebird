import { z } from "zod";
import { AgentToolSchema, SEED_BEATS, type AgentRequest, type AgentTool } from "@rarebird/contracts";
import { resolveResearchAssets } from "./research-core.js";

const planSchema = z.object({
  question: z.string().min(3).max(600),
  tools: z.array(AgentToolSchema).min(1).max(4),
  context: z.enum(["fundamentals", "liquidity", "risk"]),
}).strict();
export type AgentPlan = z.infer<typeof planSchema>;

export const AGENT_TOOL_LABELS: Record<AgentTool, string> = {
  research: "Asset research", discovery: "Market developments", reporting: "Source reporting",
  opportunities: "Reviews and anomaly watches",
  indicators: "Funding, DEX activity and stablecoins", market: "Market data and sentiment",
  chain: "Chain activity", token: "Token contracts", filings: "Issuer filings",
  investment: "Investment brief", connections: "Agent connections",
};

export function fallbackAgentPlan(question: string, history: AgentRequest["history"] = []): AgentPlan {
  const tools: AgentTool[] = [];
  const add = (tool: AgentTool) => { if (!tools.includes(tool)) tools.push(tool); };
  if (/\b(best|opportunit|recommend|attention|watch|suggest|prioriti|investigate)/i.test(question)) add("opportunities");
  if (/\b(funding|stablecoin|dex|indicator|positioning)/i.test(question)) add("indicators");
  if (/\b(sentiment|fear|greed|market overview|market cap|top crypto|total value|tvl|prices?)\b/i.test(question)) add("market");
  if (/\b(gas|block|slot|chain activity)/i.test(question)) add("chain");
  if (/\b(contract|pools?|token address)\b|0x[a-f0-9]{40}|solana:[1-9A-HJ-NP-Za-km-z]{32,44}/i.test(question)) add("token");
  if (/\b(filing|sec|earnings|revenue|financial statement)/i.test(question)) add("filings");
  if (/\b(headline|reporting|news|what.changed)/i.test(question)) add("reporting");
  if (/\b(should I invest|investment case|investment brief)/i.test(question)) add("investment");
  if (/\b(mcp|telegram|connect|api key|installation|set.?up|install)/i.test(question)) add("connections");
  if (/\b(discover|developments|across the catalog)/i.test(question)) add("discovery");
  const previous = history.at(-1);
  const explicit = resolveResearchAssets(question);
  if (/\b(risks?|downside|weakness|concerns?)\b/i.test(question)
    && (explicit.assets.length || previous?.beat_ids.length) && !previous?.token_asset) add("research");
  const followUp = !!previous && !explicit.assets.length && !explicit.candidates.length
    && /\b(it|its|that|these|those|they|them|their|also|why|risks?|downside|what about|how about|and|explain|more|accurate|performed|results|baseline)\b/i.test(question);
  if (followUp && !tools.length) for (const tool of previous.tools ?? []) add(tool);
  if (!tools.length) add("research");
  const subject = followUp ? (previous.token_asset ?? previous.beat_ids.map(id => SEED_BEATS.find(asset => asset.beat_id === id)?.label).filter(Boolean).join(" and ")) : "";
  const contextual = subject ? `${question} (Regarding ${subject}.)` : followUp ? `${question} (Follow-up to: ${previous.question})` : question;
  return { question: contextual.slice(0, 600), tools: tools.slice(0, 4), context: /risk|downside|loss/i.test(question) ? "risk" : /liquidity|cost|spread/i.test(question) ? "liquidity" : followUp ? previous.context ?? "fundamentals" : "fundamentals" };
}

/** Legacy planner no longer invokes a generative model. Existing read tools use explicit routing. */
export async function planAgent(input: AgentRequest, _oidcToken?: string | null, _request: typeof fetch = fetch): Promise<AgentPlan> {
  return fallbackAgentPlan(input.question, input.history);
}
