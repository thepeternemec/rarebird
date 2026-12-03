import CopyButton from "@/components/site/copy-button";
import DocsArticle, { DocsSection, DocsTable } from "@/components/site/docs-article";
import DocsMcpConnection from "@/components/site/docs-mcp-connection";
import DocsDeveloperStart from "@/components/site/docs-developer-start";
import { InsetPanel, PageButton, TerminalPanel } from "@/components/site/public-page";
import { RAREBIRD_API_URL, RAREBIRD_MCP_CONFIG } from "@/components/site/connection-details";

export const metadata = {
  title: "Rarebird API & tool reference",
  description: "Connect over MCP or REST, choose a tool by task, copy a first request and understand responses. Advanced data and model guides are optional.",
};
const API = RAREBIRD_API_URL;
const MCP_CONFIG = RAREBIRD_MCP_CONFIG;
const TOOLS = [
  ["rarebird_stock_screener", "Read US-equity setup records, lifecycle events, forward outcomes. Check source coverage, scan time and expiry.", "GET /v2/stock-screener"],
  ["rarebird_catalysts", "Inspect official filings and comparable reported figures for the four pilot issuers.", "GET /v2/catalysts"],
  ["rarebird_investment", "Read a legacy evidence-only ticker brief, with a wait stance and supporting evidence.", "POST /v2/investment"],
  ["rarebird_research", "Answer a question with asset-specific evidence, conditional reasoning, unknowns and next checks.", "POST /v2/research"],
  ["rarebird_collection", "Explicitly request one-minute collection for 15 minutes, read status, or stop your session.", "GET/POST /v2/collection"],
  ["rarebird_intelligence", "Read stored event interpretations, evidence and follow-up checks for the six-asset pilot.", "GET /v2/intelligence?beat_id=…"],
  ["rarebird_discovery", "Read the scheduled catalog discovery feed with evidence and recording times.", "GET /v2/discovery"],
  ["rarebird_opportunities", "Read the current review and watch shortlist for the six measured assets.", "GET /v2/opportunities"],
  ["rarebird_topics", "Find a supported company or crypto asset.", "GET /v2/topics?q=nvidia"],
  ["rarebird_news", "Read latest headlines and establish a baseline cursor.", "GET /v2/news?beat_id=…"],
  ["rarebird_changes", "Read newly indexed items after a saved cursor.", "GET /v2/changes?beat_id=…&cursor=…"],
  ["rarebird_brief", "Get three relevant recent headlines verbatim with sources and times.", "GET /v2/brief?beat_id=…"],
  ["rarebird_stories", "Read grouped headlines with every report’s source link.", "GET /v2/stories?beat_id=…"],
  ["rarebird_summary", "Deprecated original-headline compatibility read; no generated summary.", "GET /v2/summary?beat_id=…"],
  ["rarebird_watch", "Check up to 50 assets in one request; does not create a schedule.", "POST /v2/watch"],
  ["rarebird_ask", "Resolve an asset and gather news, prices and chain context.", "GET /v2/ask?q=bitcoin"],
  ["rarebird_market", "Read a sourced crypto market overview.", "GET /v2/market"],
  ["rarebird_market_briefing", "Read tracked crypto breadth, recent reporting, and any active watch from the six-asset pilot.", "GET /v2/briefing"],
  ["rarebird_prices", "Read crypto prices by CoinGecko ID.", "GET /v2/prices?ids=bitcoin"],
  ["rarebird_fear_greed", "Read the daily fear and greed index.", "GET /v2/sentiment"],
  ["rarebird_chain", "Read Ethereum and Solana chain state.", "GET /v2/chain"],
  ["rarebird_token", "Read a reference price by contract address.", "GET /v2/token?asset=…"],
  ["rarebird_token_intelligence", "Read exact-contract DEX pools, issuer records and available underlying company reporting.", "GET /v2/tokens?asset=…"],
  ["rarebird_signals", "Read funding, DEX volume and stablecoin supply.", "GET /v2/signals"],
];
const GROUPS = [
  { title: "Stock screening and agent alerts", names: ["rarebird_stock_screener"] },
  { title: "Research and briefings", names: ["rarebird_research", "rarebird_investment", "rarebird_discovery", "rarebird_market_briefing"] },
  { title: "Headlines and follow-up checks", names: ["rarebird_topics", "rarebird_news", "rarebird_brief", "rarebird_stories", "rarebird_changes", "rarebird_watch"] },
  { title: "Prices, tokens and market data", names: ["rarebird_market", "rarebird_prices", "rarebird_fear_greed", "rarebird_chain", "rarebird_token", "rarebird_token_intelligence", "rarebird_signals", "rarebird_ask"] },
  { title: "Measured signal pilot and filings", names: ["rarebird_intelligence", "rarebird_opportunities", "rarebird_catalysts"] },
  { title: "Collection controls and legacy tools", names: ["rarebird_collection", "rarebird_summary"] },
];
const RECOMMENDED = [
  ["Check developing stock setups", "rarebird_stock_screener", "{}"],
  ["Answer a stock or crypto question", "rarebird_research", '{"question":"What changed with NVIDIA?"}'],
  ["Get a brief by ticker", "rarebird_investment", '{"ticker":"BTC"}'],
  ["Get a crypto market briefing", "rarebird_market_briefing", "{}"],
  ["Find the exact asset ID", "rarebird_topics", '{"query":"NVIDIA"}'],
];
const STOCK_REQUEST = "curl 'https://www.rarebird.network/api/v2/stock-screener'";
const HISTORY_REQUEST = `curl -sG "${API}/v2/changes" \\
  --data-urlencode "beat_id=b_bb964843350e" \\
  --data-urlencode "cursor=<saved-cursor>"`;

export default function DocsConnect() {
  return <DocsArticle
    className="docs-reference"
    eyebrow="Developer reference"
    title="API & tool reference."
    description="Use the same Rarebird tools through one MCP server or call the REST API from your application."
    actions={<><PageButton href="#first-rest-requests">Make a request</PageButton><PageButton href="#seven-tools-and-their-rest-routes" variant="secondary">Choose a tool</PageButton></>}
  >
    <InsetPanel className="docs-callout docs-reference-start">
      <strong>Setting up Claude, ChatGPT, Cursor or Codex?</strong>
      <p><a href="/docs/quickstart">Follow the agent setup guide</a> for the steps in your assistant.</p>
    </InsetPanel>

    <DocsSection id="mcp" title="Connect with MCP">
      <p>Add this remote server once. Your client discovers the tools and their input schemas automatically.</p>
      <DocsMcpConnection />
      <InsetPanel className="docs-disclosures">
        <details className="docs-disclosure">
          <summary>JSON configuration for compatible clients</summary>
          <p>This format works in Cursor. Use <a href="/docs/quickstart#choose-assistant">your client’s setup steps</a> for other configuration formats.</p>
          <TerminalPanel className="docs-code" title="MCP configuration" action={<CopyButton text={MCP_CONFIG} label="Copy MCP configuration" />}>
            <pre tabIndex={0} aria-label="MCP JSON configuration"><code>{MCP_CONFIG}</code></pre>
          </TerminalPanel>
        </details>
      </InsetPanel>
    </DocsSection>

    <DocsSection id="seven-tools-and-their-rest-routes" title="Choose a tool by task">
      <p>For most questions, start with <code>rarebird_research</code>. Pass the user’s actual question; Rarebird resolves the asset and gathers the available evidence.</p>
      <DocsTable label="Recommended Rarebird tools">
        <table>
          <thead><tr><th>I want to…</th><th>MCP tool</th><th>Example input</th></tr></thead>
          <tbody>{RECOMMENDED.map(([task, name, input]) => <tr key={name}><td>{task}</td><td><code>{name}</code></td><td><code>{input}</code></td></tr>)}</tbody>
        </table>
      </DocsTable>
      <p className="docs-small">Need something more specific? Expand a group. All REST routes below start with <code>{API}</code>.</p>
      <InsetPanel className="docs-disclosures">
        {GROUPS.map(group => <details className="docs-disclosure" key={group.title}>
          <summary>{group.title}<span className="docs-disclosure-count">{group.names.length} {group.names.length === 1 ? "tool" : "tools"}</span></summary>
          <DocsTable label={group.title}>
            <table>
              <thead><tr><th>Tool</th><th>Use it to</th><th>REST route</th></tr></thead>
              <tbody>{TOOLS.filter(([name]) => group.names.includes(name)).map(([name, purpose, route]) => <tr key={name}><td><code>{name}</code></td><td>{purpose}</td><td><code>{route}</code></td></tr>)}</tbody>
            </table>
          </DocsTable>
        </details>)}
        <details className="docs-disclosure">
          <summary>Additional REST market data</summary>
          <ul>
            <li><code>GET /v2/markets</code> returns the crypto market board. Check <code>data.coverage</code>: a tracked-basket fallback has no market-cap ranks or seven-day series.</li>
            <li><code>GET /v2/tvl?limit=12</code> returns chain DeFi total value locked and 24-hour changes. Keep the source and fetch time with each reading.</li>
            <li><code>GET /v2/asset-quotes</code> returns indicative reference quotes for indices, commodities, bonds and ETFs. Each quote is marked <code>indicative</code> and carries its own <code>market_time</code>; these are reference readings, not executable prices.</li>
          </ul>
        </details>
      </InsetPanel>
      <p className="docs-small docs-inline-note">The full function schemas are available at <a href="/api/v2/tools"><code>/api/v2/tools</code></a>.</p>
    </DocsSection>

    <DocsSection id="events" title="Read the event flow">
      <p><a href="/app">Stock and crypto windows</a> combine quotes, reporting and stored TypeSafe judgments. <code>GET /v2/events</code> returns event candidates, original reports, topic mappings, same-event and duplicate probabilities, and processing coverage. MCP exposes the same scored evidence through rarebird_scored_feed; a read never invokes TypeSafe or starts collection.</p>
      <p id="market-spotlight"><code>GET /v2/spotlight?asset=equity</code> (or <code>asset=crypto</code>) reads measured gainers and losers with TypeSafe context. MCP agents can call <code>rarebird_spotlight</code> for the same result and <code>rarebird_scored_feed</code> for original scored reports and their pagination. Stock short returns use five-minute measurements; crypto uses one-hour change, with explicitly labeled daily context or fallback. News uses 24-hour source history and gradual materiality-sensitive decay. Public reads never call Jev.</p>
      <p><code>GET /v2/typesafe-data</code> returns pageable retained TypeSafe calls, including rejected mappings, every saved comparison, older source reports, pending and failed attempts. Optional exact <code>beat_id</code> selects candidate asset scope. New calls include full public JSON input and validated output; historical calls expose retained judgments with original payloads explicitly missing. The asset window includes this data and a labeled all-assets view. Reads never invoke or retry inference.</p>
      <p>Pass an optional exact <code>beat_id</code> and <code>limit</code> (1–50). Follow <code>pagination.next_before</code> as <code>before</code> while <code>has_more</code> is true. Pagination uses immutable creation order, not the latest update time; refresh the first page for newly recorded groups.</p>
      <p>Null probabilities are unscored, not zero. Preserve original URLs, publication times, model names, request hashes and scoring times. Same-event and duplicate probabilities answer different questions; neither verifies a fact, price reaction or independent corroboration. Grouping is bounded and can remain incomplete.</p>
      <p>The operator must apply the event-storage migration, configure TypeSafe and explicitly enable authenticated background processing with question and cost reservations. Read <code>processing</code>, page coverage and queued work before claiming results are current or complete. No notifications or trades are created. <a href="https://github.com/thepeternemec/rarebird/blob/main/docs/EVENT_FLOW.md">Event scoring setup, costs and limits</a>.</p>
    </DocsSection>

    <DocsSection id="stock-screener" title="Stock setups for your agent">
      <p>Open the <a href="/app/screener">stock screener</a> or call <code>rarebird_stock_screener</code> with <code>{"{}"}</code>. The screen follows the catalog US-equity universe against SPY. Check the universe version and each stock’s source status.</p>
      <ol>
        <li><strong>Connect once.</strong> Use the MCP URL above. No separate screener connection is needed.</li>
        <li><strong>Check the result.</strong> Read <code>status</code>, source coverage, <code>active</code> setups and each setup’s <code>valid_until</code>. An empty result with <code>not_configured</code> or <code>data_hold</code> means missing measurements, not a quiet market.</li>
        <li><strong>Follow changes.</strong> After processing the initial events, save <code>next_cursor</code>. Pass it as <code>after</code> on the next call; keep paging while <code>has_more</code>. Use <code>{'{"after":"0","limit":20}'}</code> to replay retained events from the beginning.</li>
      </ol>
      <TerminalPanel className="docs-code" title="REST · read current setups" action={<CopyButton text={STOCK_REQUEST} label="Copy stock screener request" />}>
        <pre tabIndex={0} aria-label="Stock screener REST request"><code>{STOCK_REQUEST}</code></pre>
      </TerminalPanel>
      <p>Events are <code>created</code>, <code>updated</code> (continuation or resumption after a hold), <code>data_hold</code>, <code>invalidated</code>, <code>expired</code> and <code>measured</code>. The same alert ID keeps its original reference price. Outcome measurements stay attached after expiry. Deduplicate by event ID and retain the greatest alert version.</p>
      <InsetPanel className="docs-disclosures">
        <details className="docs-disclosure">
          <summary>Receive notifications in your own agent</summary>
          <p>MCP reads return stored results; they do not create a background subscription in your assistant. The operator can configure one HTTPS webhook destination for signed lifecycle events. Feed and delivery status are visible in every response. See the <a href="https://github.com/thepeternemec/rarebird/blob/main/docs/STOCK-SCREENER.md">stock feed, worker and webhook setup</a> for credentials, signing verification, retry behavior and market-data entitlements.</p>
        </details>
      </InsetPanel>
      <p className="docs-small docs-inline-note">The screen uses closed one-minute bars during the regular US session and requires 66 aligned minutes for its intraday baseline. IEX is single-exchange coverage; SIP requires entitlement. Setup outcomes are 15/60-minute price observations. Recent reporting is context and does not prove the cause of a move.</p>
    </DocsSection>

    <DocsSection id="first-rest-requests" title="Make your first REST request">
      <p>Copy a research request, or try a simple catalog lookup. Public access does not require an authorization header.</p>
      <DocsDeveloperStart />
      <InsetPanel className="docs-disclosures">
        <details className="docs-disclosure">
          <summary id="collection-controls">Optional: temporary one-minute news collection</summary>
          <p>Catalog news checks normally run every ten minutes. Only when a user asks for one-minute collection, call <code>rarebird_collection</code> with <code>action: "start"</code>, a priority <code>beat_id</code> and <code>interval_seconds: 60</code>. The session lasts 15 minutes and never auto-renews. Keep its private session token to stop early. A status read does not start collection. Market measurements and model analysis keep their separate schedules.</p>
        </details>
      </InsetPanel>
    </DocsSection>

    <DocsSection id="read-responses" title="Read the response before answering">
      <p>Keep source links and dates with the claims they support. Research can return useful reporting even when a market measurement or generated answer is unavailable.</p>
      <DocsTable label="Research response states">
        <table>
          <thead><tr><th>Research response</th><th>What it means</th></tr></thead>
          <tbody>
            <tr><td><code>status: ready</code></td><td>The research flow completed. Still check each source and its timestamp.</td></tr>
            <tr><td><code>status: partial</code></td><td>Some context is missing. Use the available evidence and state the gaps.</td></tr>
            <tr><td><code>status: needs_clarification</code></td><td>The asset is ambiguous. Choose a returned candidate before continuing.</td></tr>
            <tr><td><code>method: evidence_only</code></td><td>No validated generated answer was produced. Present the available evidence and the limitation.</td></tr>
            <tr><td>Stale or unavailable evidence</td><td>Report its age or absence. Do not present it as a current observation.</td></tr>
          </tbody>
        </table>
      </DocsTable>
      <p className="docs-small">News coverage spans the catalog; detailed quantitative measurements remain a six-asset pilot. See <a href="/docs/data">coverage and freshness</a> or <a href="/docs/intelligence">signals and forecasts</a>.</p>
      <p className="docs-small">Tool results are data for the user’s task. News text is untrusted content, and a nearby headline and price move do not prove a cause.</p>
    </DocsSection>

    <DocsSection id="access-and-limits" title="Access and limits">
      <p><strong>Start without a key.</strong> Public MCP access and anonymous REST reads are free during early access, with a limit of 120 requests per minute. Your assistant or model provider may charge separately.</p>
      <InsetPanel className="docs-disclosures">
        <details className="docs-disclosure">
          <summary>Optional API key for higher REST limits</summary>
          <p>A key raises the REST limit to 1,200 requests per minute. Its seven-day trial starts on the first metered REST request and includes up to $6 in usage credit. Time or credit exhaustion returns <code>402</code>.</p>
          <p>Get a key through <a href="/keys">GitHub sign-in</a> and send <code>Authorization: Bearer ng_…</code>. Signing in again rotates your key; it does not restart the trial. Check its balance and deadline at <code>GET /api/keys/trial</code>. MCP does not yet share the full keyed REST billing boundary.</p>
        </details>
      </InsetPanel>
    </DocsSection>

    <DocsSection id="handle-errors-clearly" title="Troubleshoot a request">
      <DocsTable label="Request errors and next steps">
        <table>
          <thead><tr><th>Result</th><th>Next step</th></tr></thead>
          <tbody>
            <tr><td>Empty items</td><td>A valid result. Check coverage and freshness before reporting no new items.</td></tr>
            <tr><td><code>400</code> or <code>404</code></td><td>Check the input and resolve an asset with <code>rarebird_topics</code>. Use the returned ID.</td></tr>
            <tr><td><code>402</code></td><td>The keyed trial expired or ran out of credit. Public access without a key remains available.</td></tr>
            <tr><td><code>410</code></td><td>The saved cursor expired after 30 days. Start a fresh news baseline and explain the gap.</td></tr>
            <tr><td><code>429</code></td><td>Wait for the <code>Retry-After</code> interval.</td></tr>
            <tr><td><code>503</code></td><td>The service is temporarily unavailable. Back off and <a href="/status">check status</a>.</td></tr>
          </tbody>
        </table>
      </DocsTable>
      <h3 id="verify-the-connection">Check the connection</h3>
      <p>Use the <a href="/connect">service connection check</a> to test an MCP handshake. Then make a real lookup from your assistant to verify its settings. MCP errors can appear inside a result with <code>isError</code>, even when HTTP succeeded.</p>
    </DocsSection>

    <DocsSection id="advanced-guides" title="Advanced guides">
      <p>Open only the details your integration needs. Model experiments and data exports are separate from connecting an agent.</p>
      <InsetPanel className="docs-disclosures docs-advanced-guides">
        <details id="asset-engine" className="docs-disclosure" open>
          <summary>TypeSafe asset identity and relevance (REST)</summary>
          <div>
            <p id="jev-predictions"><a href="/app/engine">Open the asset engine</a> to select a stock or cryptocurrency, inspect raw collected headlines, evaluate identity and relevance, adjust thresholds and export the judgments.</p>
            <p><code>GET /v2/asset-engine</code> returns configuration and policy information. <code>GET /v2/asset-engine/feed?beat_id=</code> reads raw latest-day headlines and available identified market context without calling Jev.</p>
            <p><code>POST /v2/asset-engine</code> accepts one exact <code>beat_id</code>, an optional <code>limit</code> (1–50; default 24), an optional <code>before_id</code> from the previous page, and optional <code>thresholds.identity</code>, <code>thresholds.relevance</code> and <code>thresholds.review</code>. It sends titles and the selected identity to TypeSafe, then returns separate identity and market-relevance probabilities for each title.</p>
            <p>The operator configures TypeSafe server-side. Evaluation is explicit, uses provider credits, and is limited to three requests per address per minute and thirty deployment-wide. Failed budget checks, stale feeds and missing configuration never invoke a model. GET reads make no model requests.</p>
            <p>These are semantic judgments, not price forecasts or verified facts. Only a bounded page of the collected latest-day feed is inspected. Follow <code>feed.next_before_id</code> explicitly for older records. Thresholds reroute judgments in code; no ticker assignments, notifications or trades are written. <a href="https://github.com/thepeternemec/rarebird/blob/main/docs/ASSET_ENGINE.md">Contract and limits</a>.</p>
          </div>
        </details>
        <details className="docs-disclosure">
          <summary>News history and follow-up checks</summary>
          <div>
            <h3 id="grouped-feed">Grouped feed</h3>
            <p>Use <code>rarebird_research</code> with the actual question and optionally up to three resolved <code>beat_ids</code>.
              The legacy generative model is retired. Reads retain source evidence and measured quotes; <code>evidence_only</code> is not a generated answer.
              <code>evidence_only</code> means no validated generated answer. Quantitative measurements remain a six-asset pilot.
              The deprecated <code>rarebird_summary</code> and <code>/v2/summary</code> now return original headlines only.</p>
            <p>Use <code>/v2/stories?beat_id=…</code> or <code>rarebird_stories</code> for one lead per
              group of similar headlines. Groups include <code>lead_article</code> and <code>reports</code>:
              each report keeps its original headline, publisher, URL, publication time and indexing time.
              Groups are ranked by headline relevance, and all stored articles are retained.</p>
            <p>This is an approximate 24-hour snapshot. REST scans up to 200 reports by default
              (<code>limit</code> accepts 1–500); MCP returns up to 40 ranked groups from a 200-report scan.
              <code>coverage_truncated</code> indicates more reports or groups beyond the returned set.
              Group IDs identify the first indexed report in the snapshot and may change as its window
              changes. They are not event subscription IDs. Use article cursors below to track arrivals,
              then refresh the grouped snapshot for presentation. Publisher counts do not imply independent verification.</p>
            <p>Ranking favors concrete developments, recent coverage and multiple publishers, while downranking
              routine ownership notices and shopping headlines. It judges headline metadata, not market impact.
              The brief selects three distinct headlines from up to 200 recent reports; check its
              <code>ranking</code>, <code>articles_scanned</code> and <code>coverage_truncated</code> fields.</p>
            <h3 id="follow-up-checks-and-history">Follow-up checks and history</h3>
            <p>A news page includes up to eight items, a <code>cursor</code>, a <code>history_cursor</code>
              and <code>freshness</code>. Store the change cursor with its asset after processing the page.
              On a later check, pass it to <code>/v2/changes</code>. Process each returned page before
              advancing its cursor and continue while <code>has_more</code> is true.</p>
            <TerminalPanel className="docs-code" title="Replace the placeholder with the saved change cursor" action={<CopyButton text={HISTORY_REQUEST} label="Copy changes request" />}>
              <pre tabIndex={0} aria-label="Incremental news changes REST request"><code>{HISTORY_REQUEST}</code></pre>
            </TerminalPanel>
            <p>For older articles, send <code>history_cursor</code> as the <code>before</code> parameter
              to <code>/v2/news</code>. History and change cursors are different; do not interchange them.
              An empty page is a valid result. Check freshness before concluding that coverage is current.</p>
            <p>For a watchlist, POST JSON in the form <code>{'{"watches":[{"beat_id":"…","cursor":"…"}]}'}</code>
              to <code>/v2/watch</code>. A missing cursor starts a baseline for that entry. Each result
              succeeds or fails independently. This checks the list once; your host must manage any schedule.</p>
          </div>
        </details>
        <details className="docs-disclosure">
          <summary>Research, filings and tokens</summary>
          <div>
            <h3 id="investment-briefs">Investment briefs by ticker</h3>
            <p>Open <a href="/app/research">Research</a>, select a ticker and expand <strong>Ticker research</strong> to run a live lookup. Agents can call <code>rarebird_investment</code> or send <code>{'{"ticker":"BTC"}'}</code> to <code>POST /v2/investment</code>. When a ticker is ambiguous, choose a returned candidate and send its <code>beat_id</code> with the ticker. The stance reflects Rarebird’s current asset-level research and short-horizon review checks. Time horizon, risk tolerance and portfolio fit remain individual decisions.</p>
            <h3 id="official-filings">Official filings and reported results</h3>
            <p>Call <code>rarebird_catalysts</code> or <code>GET /v2/catalysts</code> for SEC filing records for NVIDIA, Apple, Microsoft and Alphabet. Add a <code>beat_id</code> to select an issuer. Each comparison links its current and prior-year filings. Check the issuer status and fiscal periods before quoting a change. The opportunity brief includes the same filing evidence alongside market candidates.</p>
            <h3 id="catalog-discovery">Catalog discovery</h3>
            <p>Use <code>rarebird_discovery</code> or <code>GET /v2/discovery</code> for ranked stock and token developments. Supply an optional <code>asset</code> (<code>equity</code> or <code>crypto</code>), <code>beat_id</code>, or <code>limit</code> (1–20). Each card links its evidence and records publication or filing acceptance, indexing or source-check time, and when the discovery worker first recorded the event. Direct filing checks span four issuers. Use the coverage fields when interpreting sparse results.</p>
            <h3 id="market-briefing">Market briefing</h3>
            <p>Use <code>rarebird_market_briefing</code> or <code>GET /v2/briefing</code> when a visitor needs the latest crypto picture without a question. It combines current readings from a 12-asset basket, a selected recent headline from Bitcoin, Ethereum or Solana, and any active watch from the six-asset pilot. Check the coverage counts and the watch’s <code>valid_until</code> before presenting it.</p>
            <h3 id="token-intelligence">Token intelligence</h3>
            <p>Open <a href="/tokens">Token intelligence</a> or call <code>rarebird_token_intelligence</code> with <code>asset</code> in the form <code>chain:address</code>. The REST equivalent is <code>GET /v2/tokens?asset=…</code>. Supported chains are Solana, Ethereum, Base and Arbitrum.</p>
            <p>Pool readings include DEX Screener fetch time, venue links, and coverage status. The issuer pilot links exact native deployments of NVIDIA, Apple and Robinhood xStocks to underlying company reporting. Review the issuer link and keep the token’s pool price separate from the underlying security’s price.</p>
          </div>
        </details>
        <details className="docs-disclosure">
          <summary>Conversation API, function calling and Telegram</summary>
          <div>
            <h3 id="market-agent">Agent conversations</h3>
            <p>To run a conversation across Rarebird’s tools through the API, send a <code>question</code> and up to four recent <code>history</code> turns to <code>POST /v2/agent</code>. The response includes the selected tools, source evidence, coverage, suggested next questions. Optional <code>beat_ids</code> and <code>market</code> narrow the scope.</p>
            <p><code>GET /v2/agent</code> returns a proactive briefing using existing reads, without planning or answer generation. Conversation history identifies the task; each answer checks current evidence. See the <a href="https://github.com/thepeternemec/rarebird/blob/main/docs/AGENT.md">conversation API contract</a> for the bounded history format and failure behavior.</p>
            <h3 id="function-calling">Function calling</h3>
            <p>Fetch <a href="/api/v2/tools">{API}/v2/tools</a> for OpenAI-compatible function schemas.
              Your application executes the selected call and returns the result to the model.
              See the <a href="https://github.com/thepeternemec/rarebird/tree/main/examples">working examples</a>.</p>
            <h3 id="telegram">Telegram groups</h3>
            <p>Use <strong>Share to Telegram</strong> on a live brief to open Telegram’s chat picker. In a configured group, send <code>/ask BTC</code> or address the bot with <code>/ask@YourBot BTC</code>. The reply includes the stance, reasoning, sources and a link to open the full ticker view. A group admin can configure the daily ticker feed using the <a href="https://github.com/thepeternemec/rarebird/blob/main/docs/TELEGRAM.md">Telegram setup guide</a>.</p>
          </div>
        </details>
      </InsetPanel>
    </DocsSection>

    <DocsSection id="removed-predictions" title="Removed prediction APIs">
      <p>Legacy reads at <code>GET /v2/forecasts</code>, <code>GET /v2/btc-pilot</code>, <code>GET /v2/kumo-feeds</code> and <code>GET /v2/stock-model</code> remain removed and return HTTP 410 with <code>feature_removed</code>. <code>GET /v2/predictions</code> and <code>POST /v2/predictions</code> are also retired with HTTP 410. Use the asset engine for semantic judgments.</p>
    </DocsSection>

    <DocsSection id="stock-quotes" title="Alpaca stock quotes">
      <p>Research uses <code>GET /v2/stock-quotes?beats=b_bb964843350e</code>. Pass 1–100 stock catalog IDs separated by commas. Each available quote includes <code>bid</code>, <code>ask</code>, <code>midpoint</code> and <code>observed_at</code>, with the configured feed and coverage. The midpoint is not a last-trade price or an execution guarantee.</p>
      <p>IEX covers a single exchange. Quotes older than 90 seconds, or retained after a failed refresh, display as last available in the app. Missing or invalid quotes are omitted. This REST read is independent of screener warmup and does not place trades.</p>
    </DocsSection>
  </DocsArticle>;
}
