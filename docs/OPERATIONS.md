> Historical PostgreSQL implementation. This playbook does not configure the current runtime. See [Vercel snapshots](VERCEL_SNAPSHOTS.md) and do not start its retired workers or migrations.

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

- **Retention.** `/api/cron/retention` runs hourly at minute 23 UTC and removes history older than seven days in bounded batches. This includes raw news, event graphs, TypeSafe inputs/outputs and usage, market bars, screener journals, Emerging evaluations and operational logs. The endpoint requires the actual cron bearer secret; a user-agent string is insufficient. A busy scoring lease defers event-graph cleanup; the next hourly run retries. There is no history archive or environment override that extends retention. Account identities, credentials, balances and payment records are preserved. See [Supabase operations](SUPABASE.md).
- **Adaptive polling.** `refresh_interval_minutes` on each catalog entry is now honoured. A topic that returned nothing on its last check backs off to `min(3 × interval, SLO − 10 minutes)` — with the catalog's 10-minute interval and 30-minute SLO, that is 20 minutes, halving the long tail's provider calls and status writes. The cap matters: backing off to the SLO itself would report a quiet topic as stale purely because it was not checked. Topics carrying news keep the configured cadence.
- **One writer per topic.** `append_news_articles` locks on `hashtext('news_articles:' || beat_id)` instead of a single global key, so concurrent topics no longer queue behind one another. The definition lives in `db/news-ingest.sql` and is applied by local setup, the production migration and the integration test.
- **Cron frequency.** Discovery runs every five minutes. The stock screener runs every minute to fit its 90-second freshness window; two-minute scheduling creates an avoidable stale interval. Event scoring and requested one-minute collection stay at one minute because their own throttles already cap them there.

Monitor database size and query load in Supabase, and function duration and usage in Vercel.

## Combined attention worker

`/api/cron/attention` runs every two minutes, offset from stock collection, and requires the same timing-safe `CRON_SECRET` authentication as event scoring. This adds 720 scheduled invocations/day; a run sends **at most one Jev request, eight assets and 88 typed judgments (five incumbent Noul plus up to six contextual Noul/Score/Choice questions per asset)**, never one call per catalog asset or public read. Source reads, selection and expiry are bounded. The latest-record table has at most one row per evaluated asset; it does not create another market-history archive.

Production inherits the existing `EVENT_SCORING_ENABLED` authorization and `TYPESAFE_API_KEY`. Explicit `EVENT_SCORING_ENABLED=false` stops both workers; `ATTENTION_SCORING_ENABLED=false` stops only combined assessment. Local/preview defaults remain disabled. Existing optional daily question/USD caps are atomically shared with headline scoring via `event_flow_budget`; reservations are not actual charges. Full input/output and measured usage use the existing TypeSafe ledger with an `attention:` group ID. No OpenAI/Gateway credentials or calls are involved.

An expiring cross-instance lease prevents overlapping paid calls. Asset lanes reserve space for independently flagged moves and news-led candidates. Each lane splits capacity between stronger measured/headline retrieval candidates and least-recently attempted assets, so the unassessed long tail cannot starve important expiring watches. Retrieval priority does not set the published Jev attention score. A changed candidate waits at least two minutes; unchanged evidence waits five. A failed/ambiguous input is not automatically retried; changed evidence waits at least ten minutes after failure. Current assets remain readable only until their original evidence-bounded expiry. A read cannot extend it, and source/queue gaps keep coverage partial.

Inputs preserve source identity: actual Alpaca US-share measurements are not replaced with tokenized stocks. Stock triggers include relative moves (2.5 deviations and 20bp), volume at least twice baseline and valid observed spreads at least 15bp (a liquidity watch, not a tradable setup). Pilot crypto retains pre-window fits, volume and volatility context and consecutive-five-minute residual acceleration (0.2 percentage-point magnitude threshold). Broad CoinGecko coverage uses a disclosed rolling-hour screen (absolute move 1%, or 0.75pp from Bitcoin), not a historical statistical anomaly. Detector v2 explicitly excludes recognized cash-pegged tokens from the Bitcoin-relative leg (USDT, USDC, DAI, USDE, FDUSD, PYUSD, TUSD, USDD, USDS, USDP, RLUSD, FRAX, USDG, GUSD, USDT0, LUSD, EURC and EURS); their own hourly move can still flag a possible depeg. This is a disclosed curated list, not a complete stablecoin classifier. Missing baselines, liquidity and prices stay null. All new detector/publication/ranking thresholds are descriptive, uncalibrated research policies—not forecasts or validated trading edges.

Storage is additive in [attention assessments](../db/attention-assessments.sql) and [the bounded Emerging journal](../db/emerging-attention.sql), applied by normal setup and the production build migration. The journal retains at most 10,000 event rows/7 days, includes nonqualifiers and keeps initial and first-qualification outcomes separate; see [Emerging methodology](EMERGING_EVENTS.md). Four bounded official feeds run before secondary/catalog ingestion within its existing deadline; no new cron is added. Deploy migrations before the scheduler runs. Inspect `/api/v2/attention` worker status, last success, source/candidate counts and returned `expires_at`; `unavailable`, expired or partial must never be presented as a quiet market. `/api/v2/stock-attention` and `/api/v2/spotlight` keep their legacy news-only and measured-mover contracts respectively.

## Status page

The page defaults to 24 hours (288 five-minute bars per service), with 4-hour and 12-hour options. Timelines scroll horizontally on narrow screens and support pointer, touch and keyboard inspection. Times default to the viewer’s local zone, with a UTC option. Each service shows its stable monitor ID, protocol or job type, endpoint, check method, observed duration or coverage, and expandable details.

## Verification

Run `npm run build:packages`, `npm run build -w @rarebird/api`, and
`node --test apps/api/dist/lib/operations-policy.test.js`. The normal `npm test`
also includes those tests and the web history tests for slot alignment, duplicate observation ordering and missing-data percentages. Build the web app and verify the `/status` page on
mobile and desktop. The public cron URL must reject unauthenticated requests,
including requests with a forged `vercel-cron` user agent.
