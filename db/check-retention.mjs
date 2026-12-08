/** Only the disposable PostgreSQL CI service, never a cloud/application database. */
import postgres from 'postgres';
import { readFileSync } from 'node:fs';
const connection = process.env.RAREBIRD_INTELLIGENCE_TEST_DATABASE_URL;
if (!connection) throw new Error('Dedicated retention test database is required');
const url = new URL(connection);
if (!['localhost','127.0.0.1'].includes(url.hostname) || url.pathname !== '/rarebird_intelligence_test') throw new Error('Refusing non-test database');
const sql = postgres(connection,{max:1,prepare:false,onnotice:()=>{}});
const rollback = new Error('rollback_fixture');
try {
  await sql.begin(async tx => {
    for (const file of ['schema.sql','news-ingest.sql','event-flow.sql','typesafe-usage.sql','attention-assessments.sql','emerging-attention.sql','discovery-shares.sql','retention.sql','private-access.sql','retention-check.sql'])
      await tx.unsafe(readFileSync(new URL(file,import.meta.url),'utf8'));
    throw rollback;
  });
} catch(error) {
  if(error!==rollback) throw error;
  console.log('Seven-day retention passed: FK-safe purge, lease coordination, payload cascades, current immutability, account preservation, idempotency and bounded batches. Fixtures rolled back.');
} finally { await sql.end({timeout:2}); }
