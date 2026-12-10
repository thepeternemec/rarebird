#!/usr/bin/env node
/** Idempotent application storage, before Vercel promotes a production build.
 * Preview/local builds must never mutate a potentially shared database.
 * No provider requests, score generation or changes to scoring authorization.
 */
import { readFileSync } from "node:fs";
import postgres from "postgres";
import { databaseUrl } from "./connection.mjs";
const deploymentMode = JSON.parse(readFileSync(new URL("../deployment-mode.json", import.meta.url), "utf8"));

if (process.env.VERCEL_ENV !== "production") {
  console.log("Event storage migration skipped outside a Vercel production build.");
} else if (deploymentMode.landingOnly === true) {
  // This committed mode also blocks all app, API, MCP and auth traffic before
  // handlers run. Restore normal migrations before reopening the application.
  console.log("Landing-only deployment: application endpoints are paused; no database migration or connection is needed.");
} else if (!databaseUrl()) {
  console.error("Production event storage migration requires DATABASE_URL; deployment must not be promoted.");
  process.exitCode = 1;
} else {
  const sql = postgres(databaseUrl(), { max: 1, prepare: false, connect_timeout: 10, onnotice: () => {} });
  try {
    const base = readFileSync(new URL("./schema.sql", import.meta.url), "utf8");
    const privacy = readFileSync(new URL("./private-access.sql", import.meta.url), "utf8");
    const schema = readFileSync(new URL("./event-flow.sql", import.meta.url), "utf8");
    const usage = readFileSync(new URL("./typesafe-usage.sql", import.meta.url), "utf8");
    const attention = readFileSync(new URL("./attention-assessments.sql", import.meta.url), "utf8");
    const emerging = readFileSync(new URL("./emerging-attention.sql", import.meta.url), "utf8");
    // Idempotent replace of the single article writer: per-topic lock instead of
    // one global writer queue. No table or data change.
    const ingest = readFileSync(new URL("./news-ingest.sql", import.meta.url), "utf8");
    await sql.begin(async tx => {
      // Existing live evidence reads can exceed five seconds on the small instance.
      // Wait at most 20 seconds for their locks; a timeout still prevents promotion.
      await tx`set local lock_timeout='20s'`;
      await tx`set local statement_timeout='60s'`;
      // A fresh database needs the base tables before functions and event indexes.
      await tx.unsafe(base);
      await tx.unsafe(ingest);
      await tx.unsafe(schema);
      await tx.unsafe(usage);
      await tx.unsafe(attention);
      await tx.unsafe(emerging);
      await tx.unsafe(readFileSync(new URL("./discovery-shares.sql", import.meta.url), "utf8"));
      await tx.unsafe(readFileSync(new URL("./retention.sql", import.meta.url), "utf8"));
      await tx.unsafe(readFileSync(new URL("./user-auth.sql", import.meta.url), "utf8"));
      await tx.unsafe(privacy);
      const [row] = await tx`select (select count(*)::int from public.event_flow_state where singleton) as event_rows,
        (select count(*)::int from public.typesafe_usage_tracking where singleton) as usage_rows,
        (select count(*)::int from public.attention_event_tracking where singleton) as emerging_rows`;
      if (row?.event_rows !== 1 || row?.usage_rows !== 1 || row?.emerging_rows !== 1) throw new Error("event_storage_validation_failed");
    });
    console.log("Production application storage migration applied. Background scoring authorization is unchanged.");
  } catch (error) {
    // Provider/database error details may contain connection information or source data.
    const code = typeof error?.code === "string" && /^[A-Z0-9_]{1,40}$/.test(error.code) ? error.code : "migration_failed";
    console.error(`Production event storage migration failed (${code}); deployment must not be promoted.`);
    process.exitCode = 1;
  } finally {
    await sql.end({ timeout: 2 });
  }
}
