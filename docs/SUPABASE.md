> Historical PostgreSQL implementation. This playbook does not configure the current runtime. See [Vercel snapshots](VERCEL_SNAPSHOTS.md) and do not start its retired workers or migrations.

# Fresh Supabase deployment

Rarebird uses standard Postgres through postgres.js. Collection, event grouping,
TypeSafe/Jev assessments, account storage and MCP/REST remain in the existing
Vercel application. Supabase supplies the database and user authentication. The
browser Data API remains disabled for application tables; account access is
verified on the server. See [social sign-in setup](AUTH.md).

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

The database starts fresh; historical rows are not imported. Scheduled workers
collect current news and observations. Previous provider credentials and the old
integration are removed. Comparisons warm up using newly collected measurements.

## Seven-day history

`db/retention.sql` defines the server-only `rarebird_prune_history` function.
`/api/cron/retention` runs hourly at minute 23 UTC, using bounded batches and a
40-second overall budget. News, scored event graphs, Jev inputs/outputs and
request logs, market bars, stock journals, Emerging evaluations and operational
history expire after seven days. Existing shorter bar cleanup remains in place.
No external history archive is created. Account identities, keys, balances,
payment records, the first API-trial marker and bounded coordination state are retained.
The trial marker must survive cleanup so an expired trial cannot restart.

A live scoring lease defers event-graph cleanup to a later run. Expired originals
and their dependent jobs/members are deleted in FK order. Recent reports detached
from an expired event anchor retain their mapping judgments and regroup through
normal materialization without a paid rescore. Current originals and completed
judgments remain immutable. Only the cleanup transaction permits expired deletes;
it does not disable triggers or grant browser roles access.

News cursors expire after seven days. The signing version changes to retire old
cursors that promised longer retention; clients must establish a new baseline.
Stock and Emerging evaluation responses advertise the same seven-day horizon.

Run `npm run build:packages && npm run db:retain` for a bounded operator cleanup.
The scheduled route requires the cron bearer secret and returns per-table delete
counts, completion and lease-busy status. Partial batches resume on the next run.
Postgres autovacuum reuses freed space; ordinary deletion does not immediately
shrink allocated database files.

Free Supabase has a 500 MB database limit. Seven-day retention limits growth but
is not a storage-size guarantee: throughput, model payload sizes, indexes and
maintenance overhead still determine capacity. Monitor disk usage and job results.
