#!/usr/bin/env node
/** A repeated migration must coexist with live evidence reads/writes. Local test DB only. */
import { spawn } from 'node:child_process';
import postgres from 'postgres';
const connection = process.env.RAREBIRD_INTELLIGENCE_TEST_DATABASE_URL;
if (!connection) throw Error('Dedicated local migration test database required');
const url = new URL(connection);
if (!['localhost','127.0.0.1'].includes(url.hostname) || url.pathname !== '/rarebird_intelligence_test') throw Error('Dedicated local migration test database required');
async function migrate() {
  const child = spawn(process.execPath, ['db/migrate-events-production.mjs'], {
    env: { ...process.env, VERCEL_ENV: 'production', DATABASE_URL: connection },
    stdio: 'inherit', timeout: 25000,
  });
  const code = await new Promise((resolve,reject) => { child.on('error',reject); child.on('exit',resolve); });
  if (code !== 0) throw Error('Production migration failed while evidence locks were held');
}
await migrate();
const sql = postgres(connection, { max: 1, prepare: false, onnotice: () => {} });
let release, ready;
const released = new Promise(resolve => { release = resolve; });
const locked = new Promise(resolve => { ready = resolve; });
const blocker = sql.begin(async tx => {
  await tx`set local idle_in_transaction_session_timeout='30s'`;
  // No rows change; these are the same table locks used by real evidence readers/writers.
  await tx`update public.event_flow_jobs set status=status where false`;
  await tx`select 1 from public.event_flow_reports limit 1`;
  ready();
  await released;
});
try {
  await Promise.race([locked,blocker.then(() => { throw Error('Evidence lock transaction ended early'); })]);
  await migrate();
  console.log('Repeated production migration passed with concurrent evidence read/write locks.');
} finally {
  release();
  await blocker;
  await sql.end({ timeout: 2 });
}
