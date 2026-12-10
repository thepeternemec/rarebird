import assert from "node:assert/strict";
import deploymentMode from "../../deployment-mode.json" with { type: "json" };
if (deploymentMode.landingOnly) {
  console.log("Live application checks skipped: this deployment intentionally pauses all backend traffic.");
  process.exit(0);
}

const endpoint = "https://www.rarebird.network/api/mcp";
let protocolVersion = "2025-03-26";
let id = 0;
async function call(method, params, timeoutMs = 30000) {
  const response = await fetch(endpoint, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Accept: "application/json, text/event-stream",
      "MCP-Protocol-Version": protocolVersion,
      "X-Rarebird-Traffic": "synthetic",
    },
    body: JSON.stringify({ jsonrpc: "2.0", id: ++id, method, params }),
    signal: AbortSignal.timeout(timeoutMs),
  });
  assert.equal(response.status, 200, method + " HTTP status");
  const body = await response.json();
  assert.equal(body.id, id);
  assert.equal(body.error, undefined, method + " protocol error");
  assert.ok(body.result, method + " result");
  return body.result;
}

let initialized;
let initializationError;
for (let attempt = 0; attempt < 10; attempt++) {
  try {
    initialized = await call("initialize", {
      protocolVersion, capabilities: {},
      clientInfo: { name: "rarebird-ci", version: "1.0" },
    }, 4000);
    assert.equal(initialized.serverInfo.name, "rarebird");
    initializationError = undefined;
    break;
  } catch (error) {
    initializationError = error;
    if (attempt < 9) await new Promise(resolve => setTimeout(resolve, 5000));
  }
}
if (initializationError) throw initializationError;
assert.ok(initialized.instructions.includes("rarebird_research"));
protocolVersion = initialized.protocolVersion;

const catalog = await call("tools/list", {});
assert.ok(catalog.tools.some(tool => tool.name === "rarebird_research"));
assert.equal(new Set(catalog.tools.map(tool => tool.name)).size, catalog.tools.length);

const called = await call("tools/call", {
  name: "rarebird_research", arguments: { question: "What happened with SUI?" },
});
assert.notEqual(called.isError, true);
assert.equal(called.structuredContent.status, "needs_clarification");
assert.equal(called.structuredContent.answer, null);
assert.deepEqual(called.structuredContent.candidates.map(asset => asset.asset).sort(), ["crypto", "equity"]);

for (const { name, args, verify } of [
  { name: "rarebird_discovery", args: { asset: "equity", limit: 3 },
    verify: data => Array.isArray(data.events) && data.coverage.catalog_total >= 2000 },
  { name: "rarebird_catalysts", args: { beat_id: "b_bb964843350e", limit: 3 },
    verify: data => data.coverage[0]?.beat_id === "b_bb964843350e" && data.coverage[0]?.status === "fresh" },
  { name: "rarebird_prices", args: { ids: ["bitcoin", "ethereum"] },
    verify: data => ["bitcoin", "ethereum"].every(id => data.data.assets.some(asset => asset.id === id && asset.price_usd > 0)) },
]) {
  const result = await call("tools/call", { name, arguments: args });
  assert.notEqual(result.isError, true, name);
  assert.ok(verify(result.structuredContent), name + " returned usable data");
  console.log(JSON.stringify({ check: name, result: "pass" }));
}

const start = Date.now();
const bitcoin = await call("tools/call", { name: "rarebird_investment", arguments: { ticker: "BTC" } });
assert.notEqual(bitcoin.isError, true);
const brief = bitcoin.structuredContent;
const research = brief.research;
assert.equal(brief.ticker, "BTC");
assert.equal(research.assets[0].ticker, "BTC");
assert.ok(brief.stance);
const fresh = new Set(research.evidence.filter(item => item.freshness === "fresh").map(item => item.id));
console.log(JSON.stringify({ case: "BTC investment brief", method: research.method, coverage: research.assets[0].news_status,
  market: research.assets[0].market_status, failure: research.generation_error, fresh_evidence: fresh.size, elapsed_ms: Date.now() - start }));
assert.equal(research.method, "evidence_only", "legacy generative research is retired");
if (fresh.size) assert.equal(research.generation_error, "legacy_model_retired");
if (research.answer) {
  for (const claim of research.answer.reasoning) assert.ok(claim.evidence_ids.every(id => fresh.has(id)), "deterministic observations cite supplied evidence");
}
assert.equal(brief.stance.state, "wait");
console.log(JSON.stringify({ service: initialized.serverInfo.name, protocolVersion,
  tools: catalog.tools.length, research: "callable", ambiguity: "preserved" }));
