import assert from "node:assert/strict";
import mode from "../../deployment-mode.json" with { type: "json" };
if (mode.landingOnly) { console.log("Public launch remains paused; live application probes skipped."); process.exit(0); }
const origin = "https://www.rarebird.network";
const search = await fetch(origin + "/api/v3/search?query=AAPL", { signal: AbortSignal.timeout(10000) });
assert.equal(search.status, 200);
const identity = (await search.json()).items.find(row => row.ticker === "AAPL" && row.asset === "equity"); assert.ok(identity);
const response = await fetch(origin + "/api/v3/asset?asset=" + identity.beat_id, { signal: AbortSignal.timeout(10000) });
assert.equal(response.status, 200);
const data = await response.json(); assert.equal(data.asset.beat_id, identity.beat_id);
for (const item of data.news.items) { assert.ok(item.identity >= .90 && item.relevance >= .65 && item.materiality >= .40); assert.ok(Date.parse(item.expires_at) > Date.now()); }
console.log(JSON.stringify({ quote: data.quote.status, accepted_news: data.news.items.length, attention: data.attention.status }));
