#!/usr/bin/env node
/**
 * Apply db/schema.sql to DATABASE_URL.
 *
 * The schema is idempotent, so this is safe to run against an existing
 * database and is the only setup step a fresh deployment needs.
 */
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";
import postgres from "postgres";
import { databaseUrl } from "./connection.mjs";

const url = databaseUrl();
if (!url) {
  console.error("missing DATABASE_URL");
  process.exit(2);
}

const here = dirname(fileURLToPath(import.meta.url));
const schema = readFileSync(join(here, "schema.sql"), "utf8");

const sql = postgres(url, { max: 1, prepare: false });
try {
  await sql.begin(async tx => {
    await tx.unsafe(schema);
    await tx.unsafe(readFileSync(join(here, "news-ingest.sql"), "utf8"));
    await tx.unsafe(readFileSync(join(here, "event-flow.sql"), "utf8"));
    await tx.unsafe(readFileSync(join(here, "typesafe-usage.sql"), "utf8"));
    await tx.unsafe(readFileSync(join(here, "attention-assessments.sql"), "utf8"));
    await tx.unsafe(readFileSync(join(here, "emerging-attention.sql"), "utf8"));
    await tx.unsafe(readFileSync(join(here, "discovery-shares.sql"), "utf8"));
    await tx.unsafe(readFileSync(join(here, "retention.sql"), "utf8"));
    await tx.unsafe(readFileSync(join(here, "user-auth.sql"), "utf8"));
    await tx.unsafe(readFileSync(join(here, "private-access.sql"), "utf8"));
  });
  const [t] = await sql`select count(*)::int as n from public.news_articles`;
  console.log(`schema applied. news_articles currently holds ${t.n} row(s).`);
} catch (error) {
  console.error("schema failed; check the database configuration and migration SQL.");
  process.exit(1);
} finally {
  await sql.end({ timeout: 2 });
}
