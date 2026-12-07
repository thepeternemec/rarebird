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

Anonymous zero-cost origin requests no longer append a redundant zero-value usage-ledger row. The indexed rate counter remains. All identified/keyed records, account/trial checks, charges, refusals and anonymous nonzero-cost usage remain. Billing only clones response JSON for the prices that depend on the body (news, changes and watch); constant-priced brief and free snapshots do not clone large bodies.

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
