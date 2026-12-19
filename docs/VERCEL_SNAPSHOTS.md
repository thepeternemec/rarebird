# Vercel snapshot runtime

The financial intelligence runtime uses Vercel Functions, a **private Vercel Blob store**, Runtime Cache and CDN delivery. It has no PostgreSQL dependency. Free early access enables public market reads and one production ten-minute cron. Both pipeline flags default to false in source; production explicitly sets them to true. Sign-in remains disabled.

## Execution

`GET /api/cron/refresh` is the only schedule in `apps/web/vercel.json`: once every ten minutes. The handler requires `CRON_SECRET`; `runRefresh` additionally requires `RAREBIRD_PIPELINE_ENABLED=true` and `VERCEL_ENV=production`. Scoring also requires `RAREBIRD_SCORING_ENABLED=true` and `TYPESAFE_API_KEY`. Deploying code alone does not turn these on. Authenticated cron requests can reach their separately protected handler while the public website remains paused.

An enabled run:

1. Reads the small control file consistently and acquires a conditional ETag lease once. Same-interval retries skip. The four-minute lease exceeds the function's three-minute maximum; there are no heartbeat writes or coordination polls.
2. Reads and prunes the previous snapshot. Runs two broad Google News searches, four rotating searches, nine crypto publisher feeds and two stock publisher feeds. The broad crypto search focuses on the last two hours. Each pass also searches 24 stock names and eight crypto names on independent rotations. Batched Alpaca snapshots and pinned CoinGecko identities supply price observations. Upstream concurrency and response sizes are bounded. Providers get one attempt per pass.
3. Queues up to twelve new stock mappings and twelve crypto mappings, fairly across exact assets, plus eight duplicate comparisons. Stable job IDs prevent repeat charging even if a different batch would create a different HTTP hash.
4. Uses at most two headline/pair evaluations and one combined attention evaluation (six assets), at most 240 questions per run. Defaults cap all reservations at 30,000 questions and 480 calls per UTC day. These are conservative usage caps, not dollar forecasts.
5. Saves a durable pending reservation **before** every paid request. Failed, pending and ambiguous jobs are not automatically retried. A failed completion write leaves its conservative pending reservation. Reads never invoke this path.
6. Uploads a bounded immutable snapshot, then conditionally swaps the control pointer after rechecking ownership. A superseded worker cannot publish. Replaced snapshots are deleted; incomplete uploads have native TTL cleanup. Lost acknowledgments are resolved by a consistent pointer read.

An empty or failed source cannot become a zero return, a quiet market, or a fabricated quote. Each provider section fails independently. A failed batch leaves the previous snapshot with its original observation times and expiry.

## Findings

Saved source-level judgments retain identity, relevance, novelty, materiality, favorable/adverse development scores, model, scoring time and request hash. Feed acceptance requires identity ≥0.90, relevance ≥0.65 and materiality ≥0.40. Exact normalized headline copies and original duplicate judgments ≥0.90 consolidate reporting. Same-event probability alone never removes a substantive update. Uncompared reports can still repeat.

Novel, material reporting independently enters News discoveries. Combined Jev assessments join that evidence with measured snapshot returns, explain what changed and why now, and carry invalidation and expiry. Sparse snapshots have an explicitly insufficient statistical baseline: no invented minute-level z-score, volume anomaly, non-response claim or future-return probability.

Movement thresholds use **percent**, not basis points: absolute measured return ≥1%, or ≥0.5% with ≥0.75 percentage-point benchmark divergence. The actual measured window and independent provider 24-hour context remain labeled. Stock last prices can remain visible outside market hours with their original timestamps; stale observations are labeled stale.

## Read and transfer costs

There are five canonical read capabilities, shared by MCP and REST. A tiny public manifest points to the immutable snapshot; public reads never download the cost/coordination ledger. Manifest generations are conditional and monotonic, so a delayed publisher cannot restore an older version. A failed manifest update is repaired by the next batch without repeating saved model jobs. A small subset of `/v2` read adapters keeps the current trader UI intact. Retired monitoring, paid evaluation, key/account-credit and SQL diagnostic engines are not mounted.

Anonymous UI responses use a CDN TTL capped at thirty seconds and the earliest included evidence expiry, without stale serving. In-process and regional read-through caching coalesce origin reads. Immutable snapshots are cached by version; control/lease/receipt reads always bypass Blob's CDN. Cache eviction may cause another Blob read, never another collection or paid model call. No database metering, read counters, view counters or per-request telemetry writes remain. Sharing is a deliberate user write to a short-lived private Blob file.

Snapshots are capped at 2 MB; older diagnostic payloads and oldest evidence yield when needed, with a coverage note. Price comparison samples keep only eight observations per asset within seventy minutes. No full price history is loaded or fetched. The source catalog is bundled and search reads it without storage access.

The previous eleven configured schedules totaled **7,801 scheduled invocations/day**. The replacement is **144/day when enabled** (98.2% fewer configured invocations). Both counts describe configuration, not measured CPU savings or an invoice. Vercel function duration, Blob operations/transfer, read traffic and TypeSafe usage remain variable costs; this does not promise a fixed monthly bill.

## Retention

The application serves only the rolling **12-hour evidence window**. Every read rechecks timestamps, even when scheduled cleanup stops. News uses publication and receipt time; a new ingestion time cannot revive an old headline. Quote memory expires twelve hours after its last successful collection; its original observation time determines whether its last available price is fresh or stale. Provider-supplied 24-hour changes are context fields, not retained price history.

Current snapshots are replaced each successful batch. Old original request payloads are removed when they reference expired reports. Diagnostic traces are limited to eight recent successful payloads and can be evicted sooner to preserve the size cap. Shared findings expire no later than their oldest included source's twelve-hour deadline; sharing does not renew retention.

**Physical cleanup differs from serving expiry.** Blob native `ttlDays` has a minimum of one day and UTC-day cleanup. A stopped worker, provisional upload or share can remain physically stored past twelve hours until native cleanup, while application readers refuse it. Immutable regional cache entries live at most one hour and are also filtered before serving. This is not a guarantee of exact twelve-hour physical deletion. See [Vercel's Blob SDK reference](https://vercel.com/docs/vercel-blob/using-blob-sdk).

The control file retains at most two UTC days of small attempt IDs, job hashes, question counts and statuses to enforce budgets across midnight/crashes. It contains no article text, old source payload or price history. This cost-safety metadata is separate from the evidence window.

## Configuration and activation

Create a private Blob store in `iad1` and connect it to the Rarebird Vercel project. Keep its credentials server-side. The SDK uses the connected `BLOB_STORE_ID` and Vercel OIDC; a long-lived read-write token is not needed. An optional server-only `BLOB_READ_WRITE_TOKEN` can support local development. No browser token or direct upload endpoint is needed. `.env.example` lists the complete active pipeline settings. `DATABASE_URL`, Supabase SQL URLs and the retired worker flags are not read by this runtime.

Production uses the connected private Blob store and existing provider credentials. Public access is controlled by `deployment-mode.json`; background work is controlled separately by the single Vercel cron and two pipeline switches. Turning off `RAREBIRD_PIPELINE_ENABLED` stops all provider/model work on the next authenticated invocation. Never enable preview pipelines or restore the removed minute schedules.

The deployed app runs without Supabase or OAuth credentials. Earlier account records remain separate from the Vercel snapshot store.

## Validation

`npm run check` builds contracts, API and Next.js and runs database-free tests. `snapshot-system.test.ts` uses an in-memory object store and the real Jev validator with a deterministic offline transport. It tests lease races/fencing, acknowledgment loss, paid-call reservations, repeat suppression, cursor sequencing, exact identity, 12-hour expiry, missing prices and a fresh official Streamable HTTP MCP client. Parser, schema, attention and browser-interface regressions remain separate checks.

## Low usage production collection

Production stock and crypto collection runs once every ten minutes through the authenticated `/api/cron/refresh` handler. `RAREBIRD_LOW_USAGE=true` limits a batch to eight new headline and asset matches, two report comparisons and at most two TypeSafe requests. Only headlines published in the last hour can enter the scoring queue. Stocks and crypto share slots evenly and can borrow unused capacity. Each asset gets one turn before another story on the same asset. The second request is reserved for combined attention so mapping work cannot consume the entire batch.

Production daily reservations are capped at 288 pipeline model requests and 13,000 typed questions. These are maximums, not spending or coverage guarantees. Failed or ambiguous attempts remain reserved. Budget exhaustion still permits collection and publishes partial scoring. The separate existing on-demand Polymarket judge retains its independent daily cap.

Before applying the 500-report limit, the worker checks each unscored headline against each matched asset. It skips likely namesakes, unsupported ticker collisions, promotions, generic forecasts and price-only recaps. A report that combines a price move with an incident or filing remains eligible. Syndicated copies share one slot per asset. The filter keeps the original title and timestamps, preserves saved judgments and treats changed amounts, timing or decisions as separate facts. Comparisons only pair selected matches with another selected match or useful scored evidence on the same asset.

The worker uses only saved market samples. It prioritizes a fresh, liquid Hyperliquid Yes book paired with its own synchronized mark on the same asset and rule. To qualify, the series must bracket publication, include a sample at least a minute later and have no gap over 12 minutes. At least one minute must separate observations. A range of 0.5% of the starting price or 2 percentage points in the midpoint is enough to skip the match, including reversals. Reference prices and perpetual marks are evaluated separately. A swing across publication can include earlier movement and does not establish a response to the story.

Headline checks can also run with price data alone or insufficient measurements. Neither establishes that the odds are unchanged. The worker does not infer a reaction from Polymarket’s rolling changes or fetch additional books. The second TypeSafe request only considers distinct, active, material developments and reserves each report once per asset. A new price alone cannot start another assessment. If a later batch detects a swing, the reviewed story stays available as moving with its original scores.

Coverage notes count copies, weak matches, older reports and observed moves excluded from that run’s incoming and retained reports. A source may return the same story again, so these counts cannot be added across runs. Only eligible matches awaiting scores contribute to the pending count. A request with an unresolved paid reservation stays unscored and cannot retry automatically. Unscored matches leave the queue at one hour, including syndicated copies of an older original. Scored evidence retains the twelve-hour cutoff.

The attention feed separates request health (`news_succeeded` of `news_requests`) from scoring backlog (`pending_mappings`) and result limits (`truncated`). All requests can succeed while the feed is still partial. The collector prioritizes recent developments over recaps. A high-quality developing crypto report can lead the app while paired price and odds samples are unavailable. This does not establish that the market has yet to react.

One shared conditional lease prevents concurrent batches from duplicating inference. Reads retain the twelve-hour evidence cutoff and never start collection or scoring. Preview still refuses live pipeline work. Quote observations keep their original timestamps, including outside equity trading hours.
