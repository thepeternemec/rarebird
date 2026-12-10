import assert from "node:assert/strict";
import deploymentMode from "../../deployment-mode.json" with { type: "json" };
if (deploymentMode.landingOnly) {
  console.log("Live application checks skipped: this deployment intentionally pauses all backend traffic.");
  process.exit(0);
}

const origin = "https://www.rarebird.network";
const read = async path => {
  const response = await fetch(origin + path, { signal: AbortSignal.timeout(15000), headers: { "X-Rarebird-Traffic": "synthetic" } });
  assert.equal(response.status, 200, path); return response.json();
};
let last;
for (let attempt = 0; attempt < 20; attempt++) {
  try {
    const engine = await read("/api/v2/asset-engine");
    assert.equal(engine.version, "typesafe-asset-v1");
    assert.equal(engine.purpose, "headline_asset_identity_and_relevance");
    assert.equal(engine.forecasts, false);
    for (const method of ["GET", "POST"]) {
      const retired = await fetch(origin + "/api/v2/predictions", { method, signal: AbortSignal.timeout(15000) });
      assert.equal(retired.status, 410);
    }
    for (const [ticker, beat] of [["AAPL", "b_7d5acdda6186"], ["BTC", "b_06c91290de1c"]]) {
      const feed = await read("/api/v2/asset-engine/feed?beat_id=" + beat + "&limit=1");
      assert.equal(feed.asset.beat_id, beat); assert.equal(feed.asset.ticker, ticker);
      assert.equal(feed.model, null); assert.deepEqual(feed.judgments, []);
      assert.ok(["not_evaluated", "no_evidence", "stale_feed"].includes(feed.status));
      for (const headline of feed.headlines) {
        assert.ok(headline.title && /^https?:\/\//.test(headline.url));
        assert.ok(Date.parse(headline.published_at) <= Date.now());
      }
      console.log(JSON.stringify({ ticker, feed: feed.feed.status, raw_headlines: feed.headlines.length, market: feed.market.status }));
    }
    const legacy = await read("/api/v2/intelligence?beat_id=b_bb964843350e&check=" + Date.now());
    assert.deepEqual(legacy.signals, [], "retired generated interpretations must not drive current signals");
    assert.ok(Array.isArray(legacy.constructions));
    const tools = await read("/api/v2/tools");
    assert.ok(tools.tools.some(item => item.function?.name === "rarebird_collection"));
    const collection = await read("/api/v2/collection?beat_id=b_bb964843350e");
    assert.equal(collection.session_token, undefined);
    for (const route of ["intelligence", "market-intelligence", "priority-news", "discovery"]) {
      const cron = await fetch(origin + "/api/cron/" + route); assert.equal(cron.status, 401);
    }
    const page = await fetch(origin + "/app/engine").then(response => response.text());
    assert.ok(page.includes("trader window") && page.includes("tw-asset-window"));
    console.log("Verified raw asset feeds, read-only TypeSafe discovery, retired model signals and authenticated collectors. No paid inference was requested.");
    process.exit(0);
  } catch (error) { last = error; console.log(error instanceof Error ? error.message : "read failed"); }
  await new Promise(resolve => setTimeout(resolve, 15000));
}
throw new Error("Deployed asset engine verification failed: " + last);
