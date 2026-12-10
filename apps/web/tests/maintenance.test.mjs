import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import ts from "typescript";
import { NextRequest, NextResponse } from "next/server.js";

const source = readFileSync(new URL("../middleware.ts", import.meta.url), "utf8");
function middlewareFor(landingOnly) {
  const module = { exports: {} };
  const stubs = {
    "next/server": { NextResponse }, "../../deployment-mode.json": { landingOnly },
    "@supabase/ssr": { createServerClient() { throw new Error("must not refresh auth"); } },
    "./lib/auth/config": { authConfig() { throw new Error("must not read auth configuration"); } },
    "./lib/auth/policy": { PRIVATE_AUTH_HEADERS: {} },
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
    assert.equal((await response.json()).status, "paused");
    assert.equal(response.headers.get("cache-control"), "no-store");
  }
});
test("all app deep links and private pages show the paused screen without retaining query data", async () => {
  const middleware = middlewareFor(true);
  for (const path of ["/app", "/app/stocks?beat=AAPL", "/app/coins/bitcoin", "/auth/callback?code=private", "/account", "/sign-in", "/discoveries/example"]) {
    const response = await middleware(new NextRequest("https://www.rarebird.network" + path));
    assert.equal(response.status, 200);
    assert.equal(response.headers.get("x-middleware-rewrite"), "https://www.rarebird.network/paused");
    assert.equal(response.headers.get("x-robots-tag"), "noindex");
  }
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
