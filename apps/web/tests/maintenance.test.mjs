import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import ts from "typescript";
import { NextRequest, NextResponse } from "next/server.js";

const source = readFileSync(new URL("../middleware.ts", import.meta.url), "utf8");
function middlewareFor(landingOnly) {
  const module = { exports: {} };
  const stubs = {
    "next/server": { NextResponse }, "../../deployment-mode.json": { landingOnly, launchMessage: "Coming early 2027." },
  };
  const { outputText } = ts.transpileModule(source, { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022, esModuleInterop: true } });
  new Function("require", "module", "exports", outputText)(id => { assert.ok(id in stubs, id); return stubs[id]; }, module, module.exports);
  return module.exports.middleware;
}
test("paused API, MCP, cron and public server actions stop before auth or database handlers", async () => {
  const middleware = middlewareFor(true);
  for (const [path, method] of [["/api/mcp", "POST"], ["/api/cron/ingest", "GET"], ["/api/v3/feed", "GET"], ["/", "POST"]]) {
    const response = await middleware(new NextRequest("https://www.rarebird.network" + path, { method, headers: { cookie: "sb-test-auth-token=saved" } }));
    assert.equal(response.status, 503);
    assert.deepEqual(await response.json(), { status: "paused", message: "Coming early 2027." });
    assert.equal(response.headers.get("cache-control"), "no-store");
  }
});
test("all app deep links and private pages show the paused screen without retaining query data", async () => {
  const middleware = middlewareFor(true);
  for (const path of ["/app", "/app/stocks?beat=AAPL", "/app/coins/bitcoin", "/auth/callback?code=private", "/account", "/sign-in", "/discoveries/example", "/connect", "/for-agents", "/docs/connect", "/docs/quickstart", "/docs/try"]) {
    const response = await middleware(new NextRequest("https://www.rarebird.network" + path));
    assert.equal(response.status, 200);
    assert.equal(response.headers.get("x-middleware-rewrite"), "https://www.rarebird.network/paused");
    assert.equal(response.headers.get("x-robots-tag"), "noindex");
  }
});
test("browser visits to API and MCP show the launch page while POST requests stay unavailable", async () => {
  const middleware = middlewareFor(true);
  for (const path of ["/api", "/api/mcp", "/api/v3/feed"]) {
    const response = await middleware(new NextRequest("https://www.rarebird.network" + path, { headers: { accept: "text/html" } }));
    assert.equal(response.headers.get("x-middleware-rewrite"), "https://www.rarebird.network/paused");
  }
  const response = await middleware(new NextRequest("https://www.rarebird.network/api/mcp", { method: "POST", headers: { accept: "text/html" } }));
  assert.equal(response.status, 503);
  assert.equal((await response.json()).message, "Coming early 2027.");
});
test("marketing and static assets remain accessible without authentication or private cache headers", async () => {
  for (const mode of [true, false]) {
    const middleware = middlewareFor(mode);
    for (const path of ["/", "/docs", "/pricing", "/paused", "/fonts/geist-latin.woff2"]) {
      const response = await middleware(new NextRequest("https://www.rarebird.network" + path));
      assert.equal(response.status, 200);
      assert.equal(response.headers.get("x-middleware-next"), "1");
      assert.equal(response.headers.get("cache-control"), null);
    }
  }
});

test("relaunch opens market and agent reads while sign-in stays disabled without auth requests", async () => {
  const middleware = middlewareFor(false);
  for (const path of ["/app/stocks", "/app/crypto", "/api/mcp", "/api/v3/asset", "/docs/quickstart"]) {
    const response = await middleware(new NextRequest("https://www.rarebird.network" + path));
    assert.equal(response.headers.get("x-middleware-next"), "1");
  }
  for (const path of ["/sign-in", "/account"]) {
    const response = await middleware(new NextRequest("https://www.rarebird.network" + path));
    assert.equal(response.headers.get("location"), "https://www.rarebird.network/app/stocks");
  }
  for (const [path, method] of [["/auth/session", "GET"], ["/auth/callback?code=private-code", "GET"], ["/account", "POST"]]) {
    const response = await middleware(new NextRequest("https://www.rarebird.network" + path, {
      method, headers: { cookie: "sb-test-auth-token=saved" },
    }));
    assert.equal(response.status, 503);
    assert.equal(response.headers.get("set-cookie"), null);
    assert.equal(response.headers.get("referrer-policy"), "no-referrer");
    assert.match(response.headers.get("cache-control"), /no-store/);
    const body = await response.text();
    assert.doesNotMatch(body, /private-code|saved/);
    assert.equal(JSON.parse(body).error.code, "authentication_disabled");
  }
});
