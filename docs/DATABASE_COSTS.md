> Historical PostgreSQL implementation. This playbook does not configure the current runtime. See [Vercel snapshots](VERCEL_SNAPSHOTS.md) and do not start its retired workers or migrations.

# Database work and public snapshot caching

## Scope

Rarebird uses Supabase Postgres with a seven-day rolling history policy. The
hourly authenticated retention job bounds news, TypeSafe payloads, market history
and operational logs; see [Supabase operations](SUPABASE.md). Collection and paid
model budgets are independent of retention. Database storage still depends on
feed volume, payload size and indexes.

Minute-level durable coordination remains. Reducing SQL calls and stored bytes
reduces database work; it does not prove a particular compute bill.

## Anonymous browser reads

The website uses `GET /api/public/snapshots/<endpoint>` for these anonymous, zero-cost latest reads:

- `attention`
- `stock-screener`
- `stock-quotes`
- `events`
- `asset-engine/feed`
- `catalysts`
- `markets` (expanded crypto catalog; shared TTL also respects the original provider basket clock)

The canonical `/api/v2` API, keyed accounting, MCP, history pagination, collection controls and explicit model POSTs remain unchanged. Custom external API bases keep using their canonical endpoints. Manual workspace refresh bypasses the public snapshot facade for its initial read.

The facade does not perform an external self-fetch. A cache miss calls the existing Hono application in-process with the real client limiter identity. Its normal origin rate limit and keyed-access protections remain. Browser readers omit credentials; the origin facade rejects authorization and cookies rather than downgrading a keyed caller.

Only successful, validated-shape, credential-independent responses receive a Vercel-only shared TTL of at most 20 seconds (10 seconds for quotes). TTL is clipped to assessment expiry and validity; stock snapshots additionally respect the 90-second scan freshness boundary and current alert deadlines. Errors, malformed/unavailable responses and expired clocks are not cached. Historical expired journal entries remain historical; they are not rewritten as current setups. There is no stale-while-revalidate window.

User-specific headers, cookies, rate counters and balances are never included in shared responses. Browsers revalidate immediately; downstream CDNs receive no-store. Cache hits intentionally avoid the origin, SQL limiter and ledger. Cache fills still use the limiter; the facade is not a way around expensive API operations. Vercel edge/WAF controls continue to apply independently.

No process-wide result cache or Blob migration is introduced. Verify actual deployed `x-vercel-cache` HIT behavior; a helper test or local server cannot prove an edge cache hit. Requests with different query strings are different cache keys.

## Polling

- Home and workspace attention use one deadline-aware timer. Feed/assessment expiry replaces the ordinary minute timer instead of creating a competing loop.
- Full stock snapshots normally poll once a minute instead of every 15 seconds. An earlier scan/alert deadline can advance the next read. Local freshness gates still hide expired or stale setups.
- Stock quotes retain their independent 15-second cadence.
- Main snapshot readers pause while hidden and do not refetch on visibility return while their last read is still within its next scheduled deadline.
- Filing coverage polls every five minutes after a successful supported response, with the previous one-minute retry after errors. Unsupported scope is learned from the service and is not repeatedly polled until the asset or explicit refresh changes. Retained filing coverage cannot remain labelled fresh after its 30-minute validity or a failed refresh.
- Local one-second expiry clocks, scrolling copies and Inspect do not issue requests or invoke models.

For a continuously visible default stock tab, timer-driven browser requests fall from approximately 12/minute to 8.2/minute before initial loads, manual actions and expiry-driven reads. This is a code-derived baseline, not measured traffic or a promised billing reduction. Shared cache hit rates depend on traffic, query reuse and edge location.

## Accounting and workers

The financial usage ledger only accepts calls belonging to a real account, including free account-key reads. Anonymous and accountless operator-key calls keep rate counters and platform telemetry but do not attempt invalid NULL-account ledger inserts. Account/trial checks, prices, charges and refusals remain unchanged. Billing only clones response JSON for the prices that depend on the body (news, changes and watch); constant-priced brief and free snapshots do not clone large bodies.

The stock worker stores per-feed/per-symbol progress in its existing snapshot. Normal reads fetch a five-minute overlap behind the last saved bar; missing/stale symbols and known gaps receive bounded 100-minute bootstrap/backfill requests. It does not apply price revisions over saved first observations. Persisted prices and observation timestamps remain immutable. Sparse instruments with unresolved gaps can still require substantial backfill.

Bar persistence filters already-saved observations before INSERT. Closed clock-only scans avoid bar I/O when no pending outcome requires final saved bars. Alert holds, expiry, outcome observations, leases and webhook outbox behavior remain. Unchanged alert records and coverage JSON are not rewritten merely for heartbeat time; a separate persisted scan heartbeat remains subject to the original 90-second freshness limit.

Schema readiness is cached per pooled SQL handle, shares concurrent initialization and retries failures. This is schema caching only, never a process-local cache of collection sessions, leases or account balances. History retention is bounded by the current seven-day policy.

## Measurement after rollout

Compare the same traffic/session period before and after deployment:

1. Vercel public snapshot requests, edge HIT/MISS ratio, errors and origin invocations.
2. Supabase CPU, memory, connection utilization and disk usage.
3. SQL calls/time/rows for limiter counters, usage inserts, stock bars and snapshot reads.
4. Worker duration, backfill volume, source holds and outcome completeness.
5. Table/index sizes, seven-day cleanup counts and backlog.

Do not equate fewer SQL statements, lower stored bytes or a 20-second client connection timeout with a proven decrease in compute-active hours. Keep durable original/model/account evidence unless a separate retention policy explicitly authorizes a change.

## Stock freshness and price-only reads

The stock screener runs every minute because its existing snapshot freshness
limit is 90 seconds. A two-minute schedule guaranteed stale gaps. This increases
stock-worker invocations relative to the earlier cost patch; leases, incremental
bar reads and unchanged-payload suppression still apply. No paid plan is enabled,
and provider delays or sparse IEX observations can still put assets on hold.

Current-price questions now read only the exact asset’s existing market adapter.
They skip news, SEC, scored-event and attention reads; unavailable quotes remain
explicit instead of falling through to a news summary. No inference is added.

## December 7 query reductions

Production cumulative query statistics identified large attention reporting sorts,
stock-bar transfers and repeated discovery failures. These are counts since the
statistics reset, not a measured hourly usage rate.

- Attention selects bounded mapping IDs and assigns exact database ordering before
  fetching original headlines and excerpts. Exact source identity and timestamp
  checks remain. The worker sorts by that ordinal, avoiding a wide text disk sort.
  Rejected, failed and pending mappings still contribute to coverage.
- Attention scheduling reads small attempt metadata for current candidates. Prior
  full assessment JSON is fetched only for the selected batch (at most eight),
  preserving discovery continuity and the existing model-call budget.
- Warm stock scans reuse one bounded baseline window only when the database's
  committed `bar_version`, feed, symbol set and time bounds match. Another worker
  commit, a cold start or a clock rewind forces a reload. Cache publication occurs
  only after a successful transaction. It caches immutable measurements, never
  leases, balances, current quotes or computed freshness. Large windows bypass it.
- Stock bars on a cache miss travel as one compact numeric array per symbol, rather than one
  repeated symbol and field-name object per minute. All six bar values and the
  original observation time survive; the full baseline window, first-observation
  immutability, late gap filling and outcome rules remain.
- Discovery's asset constraint now matches all six catalog asset classes. An index
  on `(first_indexed_at,id)` supports its exact receipt cursor. The old index-asset
  failure rolled back the entire batch and retried it without advancing progress.
  Schema bootstrap is shared per database handle rather than repeated per scan.

These changes do not clear existing evidence or shorten retention. Compare query
latency, temporary blocks and egress over equivalent intervals after rollout;
cumulative egress already used this billing cycle will not decrease retroactively.

A read-only production comparison on December 7 returned roughly 10,400 mapping
rows: the old plan took 6.57 seconds and wrote 1,040 temporary blocks; the revised
plan took 0.234 seconds with no temporary blocks. These were successive samples
under live load, not a controlled throughput benchmark. Exact output/order parity
is separately checked against PostgreSQL fixtures, including bounded pages,
failed/pending scores and mismatched source timestamps.

For one retained 100-minute stock window (77,817 bars, 1,498 symbols), JSON payload
representations measured 13,204,799 bytes before packing and 5,828,413 bytes after
packing, about 56% smaller. This measures payload representation, not total billed
Postgres wire traffic or a promised bill reduction.

Production migration lock acquisition is bounded at 20 seconds (statements remain
bounded at 60 seconds). The previous five-second lock timeout could reject a
release while an existing long evidence read completed. A timeout still rolls back
the migration and prevents promotion; workers are not cancelled to deploy.

Repeated production migrations check index and column existence before `ADD COLUMN`, retain
already-installed immutable triggers while replacing their function bodies, and
only enable RLS when it is not already enabled. This avoids exclusive locks for
no-op schema changes on busy evidence tables. Browser-role privilege revocation
still runs; fresh databases receive the same columns, triggers and RLS protection.

CI also runs the full production migration while a separate local transaction
holds the read/write table locks used by live evidence work. This catches no-op
schema statements that would unnecessarily block a busy production instance.
