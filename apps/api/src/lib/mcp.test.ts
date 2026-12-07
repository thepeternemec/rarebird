import assert from "node:assert/strict";
import { test } from "node:test";
import { NEWS_TOOLS, type CatalystRadar, type InvestmentBrief, type ResearchResponse } from "@rarebird/contracts";
import { mcpResponse } from "./mcp.js";

type RpcBody<T> = {
  error?: unknown;
  result?: {
    serverInfo?: { name: string; title?: string };
    instructions?: string;
    tools?: Array<{ name: string }>;
    content?: Array<{ type: string; text?: string }>;
    structuredContent?: T;
    isError?: boolean;
  };
};

async function call<T = ResearchResponse>(method: string, params: unknown) {
  const response = await mcpResponse(new Request("https://www.rarebird.network/api/mcp", {
    method: "POST",
    headers: { "Content-Type": "application/json", Accept: "application/json, text/event-stream", "MCP-Protocol-Version": "2025-03-26" },
    body: JSON.stringify({ jsonrpc: "2.0", id: 1, method, params }),
  }));
  assert.equal(response.status, 200);
  const body = await response.json() as RpcBody<T>;
  assert.equal(body.error, undefined);
  return body.result;
}

test("MCP initializes through the Streamable HTTP transport and publishes research guidance", { timeout: 10000 }, async () => {
  const result = await call("initialize", { protocolVersion: "2025-03-26", capabilities: {}, clientInfo: { name: "rarebird-test", version: "1.0" } });
  assert.equal(result?.serverInfo?.name, "rarebird");
  assert.equal(result?.serverInfo?.title, "Rarebird");
  assert.ok(result?.instructions?.includes("rarebird_research"));
});

test("MCP transport advertises exactly the shared tool catalog", { timeout: 10000 }, async () => {
  const result = await call("tools/list", {});
  assert.ok(result?.tools);
  assert.deepEqual(new Set(result.tools.map(tool => tool.name)), new Set(NEWS_TOOLS.map(tool => tool.name)));
});

test("MCP research preserves ambiguous identities without storage or generation", { timeout: 10000 }, async () => {
  const result = await call("tools/call", { name: "rarebird_research", arguments: { question: "What happened with SUI?" } });
  assert.notEqual(result?.isError, true);
  assert.equal(result?.structuredContent?.status, "needs_clarification");
  assert.equal(result?.structuredContent?.answer, null);
  assert.deepEqual(result?.structuredContent?.candidates.map(asset => asset.asset).sort(), ["crypto", "equity"]);
});

test("MCP transport distinguishes application tool failures from protocol failures", { timeout: 10000 }, async () => {
  const result = await call("tools/call", { name: "rarebird_nonexistent", arguments: {} });
  assert.equal(result?.isError, true);
});

test("MCP exposes filing coverage through the Rarebird alias", { timeout: 10000 }, async () => {
  const result = await call<CatalystRadar>("tools/call", { name: "rarebird_catalysts", arguments: { beat_id: "b_06c91290de1c" } });
  assert.notEqual(result?.isError, true);
  assert.equal(result?.structuredContent?.coverage[0]?.status, "unsupported");
  assert.deepEqual(result?.structuredContent?.items, []);
});

test("MCP ticker lookup asks users to disambiguate a shared symbol", async () => {
  const result = await call<InvestmentBrief>("tools/call", { name: "rarebird_investment", arguments: { ticker: "SUI" } });
  assert.equal(result?.structuredContent?.stance, null);
  assert.deepEqual(result?.structuredContent?.research.candidates.map(asset => asset.asset).sort(), ["crypto", "equity"]);
});

test("MCP exposes scored feed and spotlight tools and validates scope before doing work", async () => {
  const list=await call("tools/list",{});
  for(const name of ["rarebird_search","rarebird_attention","rarebird_asset","rarebird_feed","rarebird_research"]) assert.ok(list?.tools?.some(t=>t.name===name));
  const attention=await call("tools/call",{name:"rarebird_attention",arguments:{asset:"all"}});
  assert.equal(attention?.isError,true);
  const spotlight=await call("tools/call",{name:"rarebird_spotlight",arguments:{asset:"all"}});
  assert.equal(spotlight?.isError,true);
  const scored=await call("tools/call",{name:"rarebird_scored_feed",arguments:{beat_id:"AAPL"}});
  assert.equal(scored?.isError,true);
});


test("MCP price wording returns a real adapter quote or explicit unavailability, never a news digest", async () => {
  const saved = { ...process.env }, previousFetch = globalThis.fetch;
  Object.assign(process.env, { ALPACA_API_KEY: "test-key", ALPACA_SECRET_KEY: "test-secret", RAREBIRD_STOCK_FEED: "iex" });
  let available = true, providerReads = 0;
  globalThis.fetch = (async (input: unknown) => {
    const url = new URL(String(input));
    assert.equal(url.origin, "https://data.alpaca.markets");
    assert.equal(url.pathname, "/v2/stocks/snapshots");
    assert.equal(url.searchParams.get("symbols"), "NVDA");
    providerReads++;
    return Response.json(available ? { NVDA: { latestTrade: { p: 127.25, t: new Date(Date.now() - 1000).toISOString() } } } : {});
  }) as typeof fetch;
  try {
    for (const question of ["Give me NVDA's current stock price.", "How much is NVDA trading at right now?"]) {
      const result = await call("tools/call", { name: "rarebird_research", arguments: { question } });
      assert.equal(result?.structuredContent?.method, "measured");
      assert.match(result?.content?.[0]?.text ?? "", /USD 127.25/);
      assert.equal(result?.structuredContent?.assets[0]?.reports_scanned, 0);
    }
    available = false;
    const missing = await call("tools/call", { name: "rarebird_research", arguments: { question: "Give me NVDA's current stock price." } });
    assert.equal(missing?.structuredContent?.status, "unavailable");
    assert.match(missing?.content?.[0]?.text ?? "", /Current price unavailable for NVIDIA/);
    assert.equal(providerReads, 3, "price-only MCP calls make only their bounded market request");
  } finally { globalThis.fetch = previousFetch; process.env = saved; }
});


test("MCP useful evidence fails clearly when storage is absent, instead of falling back to noisy candidates", async () => {
  const saved = { ...process.env };
  for (const key of ["SUPABASE_POSTGRES_URL", "DATABASE_URL", "POSTGRES_URL", "POSTGRES_PRISMA_URL", "POSTGRES_URL_NON_POOLING"]) delete process.env[key];
  try {
    const result = await call("tools/call", { name: "rarebird_news", arguments: { beat_id: "b_bb964843350e" } });
    assert.equal(result?.isError, true);
    assert.equal(result?.structuredContent, undefined);
    assert.equal(JSON.parse(result?.content?.[0]?.text ?? "{}").error, "service_unavailable");
  } finally { process.env = saved; }
});
