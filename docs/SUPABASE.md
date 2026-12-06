# Fresh Supabase deployment

Rarebird uses standard Postgres through postgres.js. Collection, event grouping,
TypeSafe/Jev assessments, account storage and MCP/REST remain in the existing
Vercel application. Supabase supplies the database; its Auth and browser Data API
are not used by Rarebird.

Connect the Supabase Marketplace resource to the intended Vercel environments
with custom prefix `SUPABASE`. The app and operator scripts prefer the
server-only `SUPABASE_POSTGRES_URL` over legacy `DATABASE_URL`. Keep prepared
statements disabled for the transaction pooler. Never expose a database URL,
password or Supabase secret/service-role key through a public environment variable.

Production builds initialize the complete idempotent application schema in one
transaction before promotion. Local setup uses `npm run db:setup`. Preview builds
never migrate a shared database. The private-access migration enables RLS and
revokes browser-role table/function privileges. Rarebird's server connection must
own its application tables; it continues to enforce API authorization.

This is a fresh start: no Neon rows, account records, historical scores, worker
cursors, grants or passwords are imported. Existing Vercel provider credentials
stay in place. Scheduled workers repopulate current news and measurements after
deployment; comparisons need to warm up before they become available.

The Supabase Free database has a 500 MB allowance. An empty schema fits, but this
is not a guarantee of lasting Free usage. Existing evidence and market-baseline
retention are unchanged; monitor growth and set a separate bounded-retention
policy before the database reaches its limit. Do not remove supporting evidence
or market baselines merely to hide storage use.

Keep the old Neon resource paused until the switch is verified. An application
rollback must also restore its corresponding database environment configuration.
