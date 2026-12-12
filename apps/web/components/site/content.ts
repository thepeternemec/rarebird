/**
 * Shared pricing, roadmap, and FAQ copy for the Rarebird site.
 * Keep the current service state separate from planned paid access.
 */

/** The public, read-only news API. */
export const API_BASE = process.env.NEXT_PUBLIC_API_BASE_URL ?? "/api";

export const ROADMAP = [
  { when: "Available today", what: "One stock or crypto window joins saved prices, relevant reporting and TypeSafe AI judgments. People and agents read the same source-linked findings." },
  { when: "A smaller runtime", what: "A bounded ten-minute batch keeps twelve hours of evidence in Vercel. Reads use saved snapshots and do not start provider or model work." },
  { when: "Next", what: "Improve source coverage, exact identity matching and the questions that surface material developments. Sharing supports research and discussion in existing communities." },
  { when: "Built in the open", what: "Help improve evidence quality, measurement and agent workflows through the public source code. Saved watches, delivery and payments remain planned." },
];

export const FAQ = [
  { q: "What does Rarebird do?", a: "Rarebird highlights stock and crypto developments worth investigating. It joins available market measurements and relevant reporting, with explanations, uncertainty, source links and expiry. It does not place trades." },
  { q: "Can I use the app without an account?", a: "Yes. Open stocks or crypto, select an asset and inspect its price, reporting and metadata in one window. Public reads need no account, key or credit card during early access. Sign-in and billing are not enabled." },
  { q: "What does TypeSafe AI check?", a: "Jev assesses exact asset identity, relevance, novelty and materiality using structured questions and validated outputs. Accepted agent evidence requires identity of at least 0.90, relevance of at least 0.65 and materiality of at least 0.40. A valid schema does not make a judgment automatically correct." },
  { q: "Can news appear before a price move?", a: "News discoveries can surface novel, material reporting without requiring a measured price move. This is a reason to investigate. It does not establish that news is unpriced, or that a price will move next." },
  { q: "How recent is the evidence?", a: "Collection runs every ten minutes. Evidence is served within a rolling twelve-hour window. Each price, report and judgment retains its original timestamp. A delayed or missing source is labeled, and coverage is partial." },
  { q: "Why might a stock price be older?", a: "Rarebird displays the latest saved provider measurement with its original observation time, including outside trading hours. An older measurement is not relabeled as current. When a quote is unavailable, the response says so." },
  { q: "How do I connect an agent?", a: "Add https://www.rarebird.network/api/mcp as a remote Streamable HTTP MCP server in a compatible assistant. It exposes five tools: search, attention, asset, feed and research. The same capabilities are available over REST; the getting-started guide includes examples." },
  { q: "What can I ask?", a: "Try “What deserves attention in crypto right now?”, “What changed with NVIDIA?” or “Explain the evidence for this Apple finding.” Research answers lead with plain text; supporting evidence and scores are available when requested. A supported asset may have limited coverage." },
  { q: "Does reading a finding call a model?", a: "No. The app, MCP and API read saved snapshots. Only the scheduled production batch collects and scores new evidence, with explicit work and daily spend limits." },
  { q: "Which assets are supported?", a: "The identity catalog includes 1,528 US-listed equities, 502 crypto assets and 86 other market topics. Catalog membership is not a promise of price or news coverage. Resolve the exact asset before reading, especially when symbols collide." },
  { q: "Where do the answers come from?", a: "Reporting comes from Google News RSS and selected crypto publishers, with original headlines, publisher links and timestamps. Market measurements come from Alpaca and CoinGecko. Full article text is not collected. Source delays, missing scores and rejected matches remain visible as coverage limitations." },
  { q: "Are the scores price forecasts?", a: "No. Identity, relevance and materiality are semantic judgments. Attention prioritizes investigation, not profit. The service does not provide calibrated probabilities that a price will rise by a stated amount in the next hour." },
  { q: "Will my agent keep watching when I close the chat?", a: "Rarebird answers tool calls. Recurring checks require a schedule in your assistant or another workflow you configure. A public lookup does not subscribe you to notifications or start a personal background worker." },
  { q: "Can I share a discovery?", a: "Yes. A discovery card offers X, Telegram and copy options with its asset, explanation and source context. You choose and send the post yourself. Shared evidence retains its original expiry; sharing does not renew it." },
];

export function hhmm(iso: string | null): string {
  if (!iso) return "\u2014";
  return `${iso.slice(11, 16)}Z`;
}

