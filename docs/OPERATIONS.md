# Operational status

Public page: https://www.rarebird.network/status

- JSON: `GET https://www.rarebird.network/api/status`
- Atom: `GET https://www.rarebird.network/api/status/feed`
- Scheduled writer: `GET /api/cron/status`, every five minutes in production.

The writer requires `Authorization: Bearer $CRON_SECRET`. A user-agent header is
never accepted as authentication. Configure `CRON_SECRET` as a production-only
Vercel Secret; Vercel adds it to scheduled requests. Preview deployments do not
schedule monitoring. Do not expose the value or put it in public client config.

Each check makes an anonymous request to the fixed production news API, initializes
MCP and calls `rarebird_brief` for Nvidia. It also reads the last successful
ingestion time for every catalog asset and compares it with that asset's configured
freshness window. Empty news results are valid. AI-generated summaries, GitHub OAuth
completion, payments, individual publisher availability and other assets' end-to-end
news requests are not probed. No LLM request is made.

Results are stored in `newsbeat_operation_checks`, one row per five-minute slot.
The authenticated writer bootstraps only this additive table with `CREATE TABLE IF
NOT EXISTS`; it is also included in `db/schema.sql` for normal setup. Concurrent
or repeated checks do not overwrite an existing observation. Rows older than 45
days are pruned by the scheduled writer using the primary-key time range.

The public interfaces read stored observations, never execute probes or create
tables. They are outside API-key billing and rate-limit storage middleware, and
have a 30-second shared-cache lifetime. The JSON response carries `generated_at`,
`status`, `monitoring`, `interval_minutes`, `latest` and `history`. History exposes
at most 288 observations from the last 24 hours; `latest` retains the last
observation even if older. Database errors return HTTP 503 with unknown status,
without internal errors or credentials.

A missing history starts as unknown. Checks more than 12 minutes old (or invalid
timestamps) also make current status unknown. Stored failures remain visible in
history. Missing windows are gray, never inferred as healthy. Aggregate status
is degraded when only some monitored components fail; topic collection is
degraded if any catalog topics are stale, unchecked or failed their last attempt.
The Atom feed contains observations with stable timestamp IDs, not manually
declared incidents or guaranteed outage intervals.

This is first-party monitoring, on the same Vercel deployment and database. It
cannot independently prove availability through a complete platform outage. Use
an external monitor for that requirement. The page labels its percentage as healthy observed checks: operational observations divided by operational, degraded and unavailable observations in the selected range. Missing and unknown windows are excluded from that denominator and remain visibly gray; this is not an uptime SLA.

## Database cost controls

Managed Postgres bills compute time and storage. Four controls keep both bounded, and each is visible in the code rather than an operator habit.

- **Retention.** `/api/cron/retention` runs daily and deletes articles older than 35 days in 20,000-row chunks. The API only serves a 30-day window, so anything older was unreachable but still paid for. `RAREBIRD_RETENTION_DAYS` overrides the floor (never below 31). The first run after enabling it has a backlog to clear, which is why the delete is chunked and time-boxed.
- **Adaptive polling.** `refresh_interval_minutes` on each catalog entry is now honoured. A topic that returned nothing on its last check backs off to `min(3 × interval, SLO − 10 minutes)` — with the catalog's 10-minute interval and 30-minute SLO, that is 20 minutes, halving the long tail's provider calls and status writes. The cap matters: backing off to the SLO itself would report a quiet topic as stale purely because it was not checked. Topics carrying news keep the configured cadence.
- **One writer per topic.** `append_news_articles` locks on `hashtext('news_articles:' || beat_id)` instead of a single global key, so concurrent topics no longer queue behind one another. The definition lives in `db/news-ingest.sql` and is applied by local setup, the production migration and the integration test.
- **Cron frequency.** Discovery runs every five minutes and the stock screener every two. Event scoring and requested one-minute collection stay at one minute because their own throttles already cap them there.

Watch the effect in the Neon console as compute hours and storage, and in Vercel as function GB-hours per route.

## Status page

The page defaults to 24 hours (288 five-minute bars per service), with 4-hour and 12-hour options. Timelines scroll horizontally on narrow screens and support pointer, touch and keyboard inspection. Times default to the viewer’s local zone, with a UTC option. Each service shows its stable monitor ID, protocol or job type, endpoint, check method, observed duration or coverage, and expandable details.

## Verification

Run `npm run build:packages`, `npm run build -w @rarebird/api`, and
`node --test apps/api/dist/lib/operations-policy.test.js`. The normal `npm test`
also includes those tests and the web history tests for slot alignment, duplicate observation ordering and missing-data percentages. Build the web app and verify the `/status` page on
mobile and desktop. The public cron URL must reject unauthenticated requests,
including requests with a forged `vercel-cron` user agent.
