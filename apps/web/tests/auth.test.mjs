import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";

test("the public build has no Supabase SDK or environment configuration", () => {
  const read = path => readFileSync(new URL(path, import.meta.url), "utf8");
  for (const path of ["../package.json", "../../../package-lock.json", "../../../.env.example", "../middleware.ts"]) {
    assert.doesNotMatch(read(path), /@supabase\/|SUPABASE_/i, path);
  }
  assert.ok(!("authEnabled" in JSON.parse(read("../../../deployment-mode.json"))));
});
