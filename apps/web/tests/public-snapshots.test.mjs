import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import test from "node:test";
import ts from "typescript";
import { Hono } from "hono";

const require = createRequire(import.meta.url);
function compile(path, stubs = {}) {
  const source = readFileSync(new URL(path, import.meta.url), "utf8");
  const { outputText } = ts.transpileModule(source, { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 } });
  const module = { exports: {} };
  new Function("require", "module", "exports", outputText)(id => Object.hasOwn(stubs, id) ? stubs[id] : require(id), module, module.exports);
  return module.exports;
}
const helper = compile("../app/api/public/snapshots/snapshot.ts");
const { publicSnapshotPath, snapshotTtl, servePublicSnapshot } = helper;
const now = Date.parse("2026-12-03T18:00:00Z"), iso = delta => new Date(now + delta).toISOString();
const beat = "b_06c91290de1c";
const attention = extra => ({ status: "partial", generated_at: iso(0), valid_until: iso(60000), ranking: [{ expires_at: iso(40000), market: { expires_at: iso(30000), return_percent: null }, jev: { scores: { current_attention: null } } }], coverage: { worker_last_success_at: iso(-60000), truncated: true }, ...extra });
const request = (path = "attention", options = {}) => new Request("https://www.rarebird.network/api/public/snapshots/" + path, options);
const response = (body = attention(), options = {}) => Response.json(body, options);
const cache = res => res.headers.get("vercel-cdn-cache-control");

 test("frontend mapper allows only bounded zero-cost reads and canonicalizes query order", () => {
  assert.equal(publicSnapshotPath(`/api/v2/attention?limit=10&asset=equity`), "/api/public/snapshots/attention?asset=equity&limit=10");
  for (const path of [`events?before=9223372036854775807&beat_id=${beat}`, `asset-engine/feed?beat_id=${beat}&limit=50`, `catalysts?limit=12`, `stock-quotes?beats=${beat}`, "markets"]) assert.ok(publicSnapshotPath("/api/v2/" + path), path);
  for (const path of ["news", "changes", "watch", "brief", "research", "agent", "markets?ids=bitcoin", "markets?refresh=1", "asset-engine", "typesafe-data", "../attention", "attention/", "attention#x", "attention?refresh=1", "attention?limit=1&limit=2", "attention?asset=all", "attention?limit=51", "attention?limit=01", "attention?limit=1e1", "attention?limit=", "attention?beat_id=no", "events?before=9223372036854775808", "events?before=0", "asset-engine/feed", `asset-engine/feed?beat_id=${beat}&thresholds=1`, "stock-quotes", `stock-quotes?beats=${beat},${beat}`, "catalysts?limit=13", "attention?x=" + "x".repeat(2048)]) assert.equal(publicSnapshotPath("/api/v2/" + path), null, path);
  assert.equal(publicSnapshotPath("https://evil.test/api/v2/attention"), null);
  assert.equal(publicSnapshotPath("//evil.test/api/v2/attention"), null);
});

test("every whitelisted endpoint is zero-cost under canonical billing rules", () => {
  const { costFor } = compile("../../../packages/db/src/billing.ts");
  for (const endpoint of ["attention", "stock-screener", "events", "asset-engine/feed", "catalysts", "stock-quotes", "markets"]) assert.equal(costFor("/api/v2/" + endpoint, { items: [{}] }), 0, endpoint);
  assert.ok(costFor("/api/v2/news", { items: [{}] }) > 0);
});

test("TTL uses earliest feed, assessment and nested market expiry, floored with no stale grace", () => {
  assert.equal(snapshotTtl("attention", attention(), now), 20);
  assert.equal(snapshotTtl("attention", attention({ valid_until: iso(11001) }), now), 11);
  assert.equal(snapshotTtl("attention", attention({ ranking: [{ expires_at: iso(15000), market: { expires_at: iso(2999) } }] }), now), 2);
  for (const expires_at of [iso(-1), iso(0), iso(999), "bad", null]) assert.equal(snapshotTtl("attention", attention({ ranking: [{ expires_at }] }), now), 0);
  assert.equal(snapshotTtl("attention", attention({ generated_at: iso(-19000) }), now), 1);
  for (const body of [null, {}, attention({ error: {} }), attention({ status: "unavailable" }), attention({ generated_at: "bad" }), attention({ generated_at: iso(5000) })]) assert.equal(snapshotTtl("attention", body, now), 0);
});

test("attention cache bounds current evidence, not the frozen historical discovery anchor", async () => {
  for (const expires_at of [iso(-60000), "legacy unknown"]) {
    const body = attention();
    body.ranking[0].discovery = { anchor: { expires_at, market: { expires_at } } };
    const before = structuredClone(body);
    assert.equal(snapshotTtl("attention", body, now), 20);
    const result = await servePublicSnapshot(request(), () => response(body), () => now);
    assert.match(cache(result), /max-age=20/);
    assert.deepEqual(await result.json(), before, "historical evidence is never deleted or retimestamped");
    body.ranking[0].market.expires_at = iso(-1);
    assert.equal(snapshotTtl("attention", body, now), 0, "actual expired current market data still fails closed");
  }
  for (const row of [null, "bad", { expires_at: iso(10000), market: {} }, { expires_at: iso(10000), market: "bad" }])
    assert.equal(snapshotTtl("attention", attention({ ranking: [row] }), now), 0);
});

test("cache eligibility respects endpoint contracts, preserving partial coverage", () => {
  assert.equal(snapshotTtl("events", { status: "partial", generated_at: iso(0), events: [] }, now), 20);
  assert.equal(snapshotTtl("events", { status: "pending", generated_at: iso(0), events: [] }, now), 0);
  const feed = { status: "not_evaluated", generated_at: iso(0), feed: { status: "fresh" }, market: { status: "unavailable", price_usd: null }, usage: null };
  assert.equal(snapshotTtl("asset-engine/feed", feed, now), 20);
  assert.equal(snapshotTtl("asset-engine/feed", { ...feed, usage: { input_tokens: 1 } }, now), 0);
  assert.equal(snapshotTtl("asset-engine/feed", { ...feed, feed: { status: "stale" } }, now), 0);
  assert.equal(snapshotTtl("catalysts", { status: "partial", generated_at: iso(0), coverage: [] }, now), 20);
  assert.equal(snapshotTtl("stock-quotes", { source: "alpaca", fetched_at: iso(0), quotes: {}, prices: {} }, now), 0);
  assert.equal(snapshotTtl("stock-quotes", { source: "alpaca", fetched_at: iso(0), quotes: { [beat]: { observed_at: iso(-2000) } } }, now), 10);
});

test("catalog markets cache clips the original provider clock and never relabels stale or failed coverage", async () => {
  const body = { source: "coingecko", fetched_at: iso(-90000), ttl_seconds: 120, freshness: { status: "fresh" },
    data: { coverage: "catalog", assets: [{ id: "bitcoin", price_usd: null, observed_at: null }], catalog_coverage: { total: 502, mapped: 468, quoted: 0, unmapped: [beat], missing: [], unavailable: ["b_missing_batch"] } } };
  assert.equal(snapshotTtl("markets", body, now), 20);
  assert.equal(snapshotTtl("markets", { ...body, fetched_at: iso(-110000) }, now), 10);
  assert.equal(snapshotTtl("markets", { ...body, fetched_at: iso(-120000) }, now), 0);
  assert.equal(snapshotTtl("markets", { ...body, freshness: { status: "stale" } }, now), 0);
  assert.equal(snapshotTtl("markets", { ...body, ttl_seconds: 10000 }, now), 0);
  assert.equal(snapshotTtl("markets", { ...body, source: "unknown" }, now), 0);
  const result = await servePublicSnapshot(request("markets"), () => response(body), () => now);
  assert.deepEqual(await result.json(), body); assert.match(cache(result), /max-age=20/);
});

test("screener TTL bounds current rows and scan freshness without altering historical journal", async () => {
  const current = { state: "active", closed_at: null, expires_at: iso(50000), valid_until: iso(15000) };
  const historical = { state: "expired", closed_at: iso(-10000), expires_at: iso(-10000), valid_until: iso(-20000) };
  const feed = { generated_at: iso(0), status: "monitoring", source: { last_scan_at: iso(-80000) }, active: [current], recent: [current, historical], events: [{ alert: { ...historical, state: "active", closed_at: null } }], event_delivery: [{ attempts: 2 }], delivery: { pending: 1 } };
  assert.equal(publicSnapshotPath("/api/v2/stock-screener?limit=20&after=0"), "/api/public/snapshots/stock-screener?after=0&limit=20");
  for (const query of ["after=-1", "after=" + "9".repeat(19), "alert_id=no", "limit=51", "user_id=1"]) assert.equal(publicSnapshotPath("/api/v2/stock-screener?" + query), null);
  assert.equal(snapshotTtl("stock-screener", feed, now), 10);
  assert.equal(snapshotTtl("stock-screener", { ...feed, source: { last_scan_at: iso(-60000) } }, now), 15);
  assert.equal(snapshotTtl("stock-screener", { ...feed, source: { last_scan_at: iso(-90000) } }, now), 0);
  assert.equal(snapshotTtl("stock-screener", { ...feed, active: [{ ...current, valid_until: iso(-1) }] }, now), 0);
  assert.equal(snapshotTtl("stock-screener", { ...feed, status: "unavailable" }, now), 0);
  assert.equal(snapshotTtl("stock-screener", { ...feed, status: "not_configured" }, now), 0);
  const serialized = JSON.stringify(feed);
  const result = await servePublicSnapshot(request("stock-screener?after=0"), () => new Response(serialized, { headers: { "content-type": "application/json" } }), () => now);
  assert.equal(await result.text(), serialized); assert.match(cache(result), /max-age=10/);
});

test("credentials, invalid queries and non-GET never enter origin middleware", async () => {
  let calls = 0;
  const fetchApi = () => { calls++; return response(); };
  for (const headers of [{ authorization: "Bearer secret" }, { authorization: "" }, { cookie: "session=secret" }, { "proxy-authorization": "secret" }, { "x-api-key": "secret" }]) {
    const result = await servePublicSnapshot(request("attention", { headers }), fetchApi, () => now);
    assert.equal(result.status, 400); assert.equal(cache(result), "no-store");
  }
  for (const method of ["POST", "HEAD", "OPTIONS", "PUT", "DELETE", "PATCH"]) assert.equal((await servePublicSnapshot(request("attention", { method }), fetchApi)).status, 405);
  assert.equal((await servePublicSnapshot(request("attention?bust=1"), fetchApi)).status, 400);
  assert.equal(calls, 0);
});

test("origin fills keep original API URL, client limiter headers, no credentials or network self-fetch", async () => {
  const result = await servePublicSnapshot(request(`attention?limit=10&asset=equity`, { headers: { "x-forwarded-for": "203.0.113.8, 10.0.0.1", "x-real-ip": "203.0.113.8", "x-vercel-forwarded-for": "203.0.113.8", "user-agent": "test", "x-session-secret": "must-not-forward", "x-vercel-oidc-token": "must-not-forward" } }), forwarded => {
    assert.equal(forwarded.url, "https://www.rarebird.network/api/v2/attention?asset=equity&limit=10");
    assert.equal(forwarded.headers.get("x-forwarded-for"), "203.0.113.8, 10.0.0.1");
    assert.equal(forwarded.headers.get("x-real-ip"), "203.0.113.8");
    assert.equal(forwarded.credentials, "omit");
    assert.deepEqual([...forwarded.headers.keys()].sort(), ["accept", "user-agent", "x-forwarded-for", "x-real-ip", "x-vercel-forwarded-for"].sort());
    return response();
  }, () => now);
  assert.equal(result.status, 200); assert.match(cache(result), /max-age=20/);
});

test("public response strips all origin per-user, rate, billing and timing headers and preserves exact bytes", async () => {
  const body = JSON.stringify(attention(), null, 2);
  const headers = { "content-type": "application/json", "x-ratelimit-tier": "anonymous", "x-ratelimit-limit": "120", "x-ratelimit-remaining": "119", "x-rarebird-cost-micro": "0", "x-rarebird-ms": "80", "x-future-user-header": "secret", "cache-control": "no-store" };
  const result = await servePublicSnapshot(request(), () => new Response(body, { headers }), () => now);
  assert.equal(await result.text(), body);
  assert.deepEqual([...result.headers.keys()].sort(), ["cache-control", "cdn-cache-control", "content-type", "vercel-cdn-cache-control"]);
  assert.equal(result.headers.get("cache-control"), "public, max-age=0, must-revalidate");
  assert.equal(result.headers.get("cdn-cache-control"), "no-store");
  assert.doesNotMatch(cache(result), /stale/);
});

test("errors, malformed JSON, personalized and metered responses can never be cached", async () => {
  for (const status of [400, 401, 402, 404, 429, 500, 503]) {
    const result = await servePublicSnapshot(request(), () => response(attention(), { status, headers: { "retry-after": "60", "x-ratelimit-remaining": "0" } }), () => now);
    assert.equal(result.status, status); assert.equal(cache(result), "no-store");
    assert.equal(result.headers.get("x-ratelimit-remaining"), null);
    assert.equal(result.headers.get("retry-after"), status === 429 ? "60" : null);
  }
  for (const headers of [{ "set-cookie": "session=secret" }, { "x-ratelimit-tier": "keyed" }, { "x-rarebird-credits-micro": "1" }, { "x-rarebird-trial-expires-at": iso(1000) }, { "x-rarebird-charged-micro": "1" }, { "x-rarebird-cost-micro": "1" }, { vary: "Authorization" }]) {
    const result = await servePublicSnapshot(request(), () => response(attention(), { headers }), () => now);
    assert.equal(cache(result), "no-store", JSON.stringify(headers));
    for (const name of Object.keys(headers)) assert.equal(result.headers.get(name), null);
  }
  const malformed = await servePublicSnapshot(request(), () => new Response("{bad", { headers: { "content-type": "application/json" } }), () => now);
  assert.equal(cache(malformed), "no-store");
  const unavailable = await servePublicSnapshot(request(), () => { throw Error("down"); }, () => now);
  assert.equal(unavailable.status, 503); assert.equal(cache(unavailable), "no-store");
});

test("actual Next adapter mounts Hono middleware on /api/v2 and returns explicit CDN headers", async () => {
  const app = new Hono();
  let middlewareCalls = 0;
  app.use("*", async (c, next) => { middlewareCalls++; assert.equal(c.req.path, "/api/v2/attention"); assert.equal(c.req.header("x-forwarded-for"), "203.0.113.9"); await next(); c.header("X-RateLimit-Remaining", "119"); });
  app.get("/v2/attention", c => c.json({ ...attention(), generated_at: new Date().toISOString(), valid_until: new Date(Date.now() + 60000).toISOString(), ranking: [] }));
  const adapter = compile("../app/api/public/snapshots/[...endpoint]/route.ts", { "@rarebird/api": { default: app }, "../snapshot": helper });
  assert.equal(adapter.dynamic, "force-dynamic"); assert.equal(adapter.runtime, "nodejs");
  const result = await adapter.GET(request("attention", { headers: { "x-forwarded-for": "203.0.113.9" } }));
  assert.equal(result.status, 200); assert.match(cache(result), /max-age=19|20/);
  assert.equal(result.headers.get("x-ratelimit-remaining"), null); assert.equal(middlewareCalls, 1);
  await adapter.GET(request("attention", { headers: { "x-forwarded-for": "203.0.113.9" } }));
  assert.equal(middlewareCalls, 2, "there is no distributed or process origin cache; each miss retains limiter");
});
