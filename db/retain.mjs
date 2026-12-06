#!/usr/bin/env node
/** npm run build:packages && npm run db:retain — seven-day history, bounded batches. */
import postgres from 'postgres';
import { databaseUrl } from './connection.mjs';
import { pruneHistory } from '../packages/db/dist/retention.js';
const url = databaseUrl();
if (!url) { console.error('missing database connection'); process.exit(2); }
const sql = postgres(url, { max: 1, prepare: false, onnotice: () => {} });
try {
  const started = Date.now(), counts = {};
  let result;
  do {
    result = await sql.begin(async tx => {
      await tx`set local lock_timeout='2s'`;
      await tx`set local statement_timeout='5s'`;
      return pruneHistory(tx);
    });
    for (const [table, removed] of Object.entries(result.counts)) counts[table] = (counts[table] ?? 0) + removed;
    if (Object.values(result.counts).every(n => n === 0)) break;
  } while (!result.complete && Date.now() - started < 40_000);
  console.log(JSON.stringify({ retention_days: 7, complete: result.complete, event_graph_busy: result.event_graph_busy, counts }));
} catch { console.error('History retention failed; no credentials or provider details logged.'); process.exitCode = 1; }
finally { await sql.end({ timeout: 2 }); }
