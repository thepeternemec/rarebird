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
const { publicSnapshotPath, servePublicSnapshot } = compile("../app/api/public/snapshots/snapshot.ts");
const beat = "b_7d5acdda6186";
const request = (path = "attention", options = {}) => new Request("https://www.rarebird.network/api/public/snapshots/" + path, options);
test("anonymous mapper only permits bounded saved workspace reads", () => {
  assert.equal(publicSnapshotPath("/api/v2/attention?limit=10&asset=equity"), "/api/public/snapshots/attention?asset=equity&limit=10");
  for (const path of ["attention?limit=51", "attention?limit=1&limit=2", "attention?refresh=1", "typesafe-data", "research", "../attention", "stock-quotes", "https://evil.test/api/v2/attention"]) assert.equal(publicSnapshotPath(path.startsWith("https:") ? path : "/api/v2/" + path), null);
  assert.ok(publicSnapshotPath("/api/v2/stock-quotes?beats=" + beat));
});
test("snapshot reads cannot forward cookies, keys, write methods or arbitrary routes", async () => {
  let called = 0; const read = () => { called++; return Response.json({}); };
  for (const header of ["authorization", "cookie", "proxy-authorization", "x-api-key"]) assert.equal((await servePublicSnapshot(request("attention", { headers: { [header]: "private" } }), read)).status, 400);
  for (const method of ["HEAD", "POST", "PUT", "DELETE"]) assert.equal((await servePublicSnapshot(request("attention", { method }), read)).status, 405);
  assert.equal((await servePublicSnapshot(request("attention?limit=999"), read)).status, 400); assert.equal(called, 0);
});
test("canonical retention deadline is never extended; payload values and nulls remain untouched", async () => {
  const body = { original_time: "2026-12-12T12:00:00Z", confidence: null, rows: [1, 2] };
  const response = await servePublicSnapshot(request("attention?limit=1"), forwarded => {
    assert.equal(new URL(forwarded.url).pathname, "/api/v2/attention"); assert.equal(forwarded.headers.get("accept"), "application/json");
    return Response.json(body, { headers: { "Cache-Control": "public, max-age=0, s-maxage=2" } });
  });
  assert.deepEqual(await response.json(), body); assert.equal(response.headers.get("vercel-cdn-cache-control"), "public, s-maxage=2");
  assert.equal(response.headers.get("cache-control"), "no-store"); assert.ok(!response.headers.get("vercel-cdn-cache-control").includes("stale"));
});
test("errors, private responses and expired evidence are never cached; overlong policies are capped", async () => {
  for (const [status, policy] of [[503,"public, s-maxage=30"],[200,"no-store"],[200,"private, s-maxage=30"],[200,"public, s-maxage=0"],[200,""]]) {
    const response = await servePublicSnapshot(request(), () => Response.json({}, { status, headers: { "Cache-Control": policy } }));
    assert.equal(response.headers.get("vercel-cdn-cache-control"), "no-store");
  }
  assert.equal((await servePublicSnapshot(request(), () => Response.json({}, { headers: { "Cache-Control": "public, s-maxage=600" } }))).headers.get("vercel-cdn-cache-control"), "public, s-maxage=30");
  assert.equal((await servePublicSnapshot(request(), () => Response.json({}, { headers: { "Set-Cookie": "private" } }))).status, 503);
});
