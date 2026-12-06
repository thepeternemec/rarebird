import assert from "node:assert/strict";
import { test } from "node:test";
import { databaseUrl } from "../../../db/connection.mjs";

test("operator scripts select the same Supabase connection as the running application", () => {
  assert.equal(databaseUrl({ SUPABASE_POSTGRES_URL: "supabase", DATABASE_URL: "local" }), "supabase");
  assert.equal(databaseUrl({ DATABASE_URL: "portable" }), "portable");
  assert.equal(databaseUrl({ SUPABASE_POSTGRES_URL: "", DATABASE_URL: "portable" }), "portable");
  assert.equal(databaseUrl({}), undefined);
});
