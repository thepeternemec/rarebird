import assert from "node:assert/strict";
import { test } from "node:test";
import { env, hasDatabaseEnv } from "./client.js";

test("linked Supabase replaces the generic local connection for all runtime database consumers", () => {
  const previous = { DATABASE_URL: process.env.DATABASE_URL, SUPABASE_POSTGRES_URL: process.env.SUPABASE_POSTGRES_URL };
  try {
    process.env.DATABASE_URL = "postgres://legacy.invalid/db";
    process.env.SUPABASE_POSTGRES_URL = "postgres://supabase.invalid/db";
    assert.equal(env("DATABASE_URL"), process.env.SUPABASE_POSTGRES_URL);
    assert.equal(hasDatabaseEnv(), true);
    process.env.SUPABASE_POSTGRES_URL = "";
    assert.equal(env("DATABASE_URL"), process.env.DATABASE_URL);
    process.env.DATABASE_URL = "";
    assert.equal(hasDatabaseEnv(), false);
  } finally {
    for (const [key, value] of Object.entries(previous)) {
      if (value === undefined) delete process.env[key]; else process.env[key] = value;
    }
  }
});
