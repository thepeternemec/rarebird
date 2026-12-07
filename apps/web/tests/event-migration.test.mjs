import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import { test } from "node:test";

const script = fileURLToPath(new URL("../../../db/migrate-events-production.mjs", import.meta.url));
for (const environment of ["", "preview", "development"]) {
  test(`event production migration skips ${environment || "local"} without connecting`, () => {
    const result = spawnSync(process.execPath, [script], { encoding: "utf8", timeout: 10_000,
      env: { ...process.env, VERCEL_ENV: environment, SUPABASE_POSTGRES_URL: "", DATABASE_URL: "DO_NOT_CONNECT_OR_PRINT_THIS_FIXTURE" } });
    assert.equal(result.status, 0, result.stderr);
    assert.match(result.stdout, /skipped outside a Vercel production build/);
    assert.ok(!`${result.stdout}${result.stderr}`.includes("DO_NOT_CONNECT_OR_PRINT_THIS_FIXTURE"));
  });
}
test("production event migration fails closed without database configuration", () => {
  const result = spawnSync(process.execPath, [script], { encoding: "utf8", timeout: 10_000,
    env: { ...process.env, VERCEL_ENV: "production", SUPABASE_POSTGRES_URL: "", DATABASE_URL: "" } });
  assert.equal(result.status, 1);
  assert.match(result.stderr, /requires DATABASE_URL/);
});
test("Vercel initializes private application storage after a successful build", () => {
  const config = JSON.parse(readFileSync(new URL("../vercel.json", import.meta.url), "utf8"));
  assert.match(config.buildCommand, /npm run build && node db\/migrate-events-production\.mjs$/);
  const source = readFileSync(script, "utf8");
  assert.match(source, /sql\.begin/);
  assert.match(source, /lock_timeout='20s'/);
  assert.match(source, /statement_timeout='60s'/);
  assert.match(source, /"\.\/schema\.sql"/);
  assert.match(source, /await tx\.unsafe\(base\)/);
  assert.match(source, /await tx\.unsafe\(privacy\)/);
  assert.match(source, /"\.\/emerging-attention\.sql"/);
  assert.match(source, /await tx\.unsafe\(emerging\)/);
  assert.match(source, /attention_event_tracking where singleton/);
});
