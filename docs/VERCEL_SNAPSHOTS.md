# Vercel snapshot runtime

The financial intelligence runtime uses Vercel Functions, a **private Vercel Blob store**, Runtime Cache and CDN delivery. It has no PostgreSQL dependency. Free early access enables public market reads and separate schedules for the full feed and short crypto contracts. Both pipeline flags default to false in source; production explicitly sets them to true. Sign-in remains disabled.

## Execution

`GET /api/cron/refresh` runs the main collection every ten minutes. The handler requires `CRON_SECRET`; `runRefresh` additionally requires `RAREBIRD_PIPELINE_ENABLED=true` and `VERCEL_ENV=production`. Scoring also requires `RAREBIRD_SCORING_ENABLED=true` and `TYPESAFE_API_KEY`. Deploying code alone does not turn these on. Only the authenticated main refresh can run while the public website is paused.

The separate `GET /api/cron/crypto-odds` schedule checks the eight 15-minute
markets every minute. It requires the same secret and production pipeline,
low usage mode and the `kalshi`, `polymarketPairs` and `minuteOdds` switches.
Set `RAREBIRD_CRYPTO_ODDS_ENABLED=false` to stop these reads and writes.
Disabling either venue also disables this comparison. Remove its cron entry
to stop the scheduled invocation itself.

A single private Blob stores the UTC minute reservation and the last usable
quotes with the current quarter’s verified Polymarket contract IDs.
The worker uses one conditional write to reserve each minute before
reading Kalshi and Polymarket books in two batches, then a second
conditional write to publish. A Gamma lookup identifies contracts once
per quarter when coverage is complete. Partial catalogs can be rechecked
on five-minute boundaries. Missing catalogs wait for the next run.
A failed attempt leaves the last quotes with their original expiry.
Repeated deliveries for the same minute skip collection. The worker never
reads the main snapshot or runs news processing or inference. Visitors share
a CDN-cached response that expires within 15 seconds, at the minute boundary
or at quote expiry, whichever comes first.

### Watch live

The minute cron grants access to the verified quarter when `liveOdds` is on.
Set `RAREBIRD_CRYPTO_STREAM_ENABLED=false` to disable the relay independently.
The [Polymarket market stream](https://docs.polymarket.com/market-data/realtime-data)
is public. [Kalshi WebSockets](https://docs.kalshi.com/getting_started/quick_start_websockets)
require authentication even for the public ticker channel. Configure a
[market-data key](https://docs.kalshi.com/getting_started/api_keys) as sensitive
Production variables `KALSHI_API_KEY_ID` and `KALSHI_PRIVATE_KEY`, then redeploy.
Supply the private key in PEM format with real or escaped newlines. Both Ed25519
and RSA-PSS are supported. Keep credentials server-side. The relay subscribes
only to market data and never places orders.

Only the visible Crypto 15m view can opt into `GET /api/markets/crypto/live`.
It receives one compact server-sent event per second. The server opens one
Polymarket subscription and, with credentials, one Kalshi ticker subscription.
If a socket is missing, fails to return fresh quotes within two seconds of
startup, or stops delivering usable quotes for five seconds, the relay checks
that venue’s public books in a single shared request every five seconds.
A new valid tick restores streaming. An unsuccessful check doubles the delay
up to 40 seconds. No checks run without a viewer. The board labels sampled
feeds and keeps minute snapshots separate. The Kalshi sample time is the
HTTP response date, not the exchange time of the last order.

The private `rarebird/v1/crypto-stream.json` lease limits the deployment to
one relay at a time and two starts per UTC minute. Up to 100 viewers can
share it on the same function instance. Other instances or excess viewers
fall back to snapshots. Admission reads the current private minute object
and lease. The relay writes the reservation once and can release it early
on disconnect. There are no per-tick writes, AI requests or new schedules.

Requests rotate after four minutes or at quarter close. [Request cancellation](https://vercel.com/docs/functions/functions-api-reference)
stops upstream work when the last viewer leaves. Sessions consume Vercel
function duration, memory, CPU and transfer while active. Traffic increases
with the number of viewers and venue activity.

### Main feed

The main refresh follows these steps.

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

The main worker has **144 scheduled invocations per day**. Crypto odds add
**1,440 scheduled invocations per day**, up to 2,880 quote requests and
2,880 successful Blob writes per day. With complete coverage, contract
discovery adds 96 requests per day. The absolute limit including discovery
is three provider requests per scheduled minute. Vercel function
duration, storage operations and transfer vary with traffic and availability.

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

Each run makes 17 news requests across six Google News searches and eleven publisher feeds. The time limit comes first in each search, followed by a group of quoted terms. A trailing time limit on long queries returned months-old results during testing. The worker always checks publication times locally.

Five searches use a two-hour window to retain overlap for syndicated headlines. One targets first-hour ticker and network terms for the eight paired crypto assets. Two groups of twelve equity names and one group of eight coins rotate through the catalog. An additional stock search checks for guidance changes, contracts, deals, recalls and exchange mentions across the catalog each run. Candidate selection still requires a tracked asset. Currency conversion pages, price bets and forecasts are filtered before AI scoring.

News coverage distinguishes successful requests from feed entries published in the last hour. The first-hour totals cover all feeds before filtering. The same article can appear in more than one result and name several assets, so these counts do not measure unique events or AI calls. The app lists developing stories with an unconfirmed price reaction separately from price watches and measured price-and-odds pairs. A story may qualify before a second price observation arrives. It takes additional evidence to verify a quiet price or odds range.

The combined discovery response holds up to 20 assets. Each asset class has ten reserved places. Fresh developments can use empty places from the other class. Within each asset, active paired reports and price watches take priority before the six-report cutoff. If the response still omits eligible assets, the coverage notes give the number displayed and the number available.

Price watches distinguish Hyperliquid minute closes (`price_watch`) from saved stock and crypto snapshots (`sample_watch`). The latter requires a quote before publication and a fresh quote at least a minute after publication from the same feed. Gaps over 12 minutes, a missing refresh or a change of feed invalidate the window. A range of 0.5% or more, even on a reversal, disqualifies the watch. Moves between samples can be missed. Odds remain unverified unless a separate contract pairing qualifies. Watches expire within 12 minutes of the last quote or an hour after publication, whichever comes first.

Headlines with a unique ticker and specific issuer or token action can enter the screening queue. TypeSafe AI still checks identity and relevance. In low usage mode, paired stories lead. Concrete announcements from the latest ten minutes can be scored ahead of older reports even before a post-publication quote arrives. Each new batch rechecks saved stories against prices without purchasing another news judgment.

Production stock and crypto collection runs once every ten minutes through the authenticated `/api/cron/refresh` handler. `RAREBIRD_LOW_USAGE=true` limits a batch to eight new headline and asset matches, two report comparisons and at most two TypeSafe requests. Only headlines published in the last hour can enter the scoring queue. Stocks and crypto share slots evenly and can borrow unused capacity. Each asset gets one turn before another story on the same asset. The second request is reserved for combined attention so mapping work cannot consume the entire batch.

Production daily reservations are capped at 288 pipeline model requests and 13,000 typed questions. These are maximums, not spending or coverage guarantees. Failed or ambiguous attempts remain reserved. Budget exhaustion still permits collection and publishes partial scoring. The separate existing on-demand Polymarket judge retains its independent daily cap.

Before applying the 500-report limit, the worker checks each unscored headline against each matched asset. It skips likely namesakes, unsupported ticker collisions, promotions, generic forecasts and price-only recaps. A report that combines a price move with an incident or filing remains eligible. Syndicated copies share one slot per asset. The filter keeps the original title and timestamps, preserves saved judgments and treats changed amounts, timing or decisions as separate facts. Comparisons only pair selected matches with another selected match or useful scored evidence on the same asset.

A developing story gets priority when fresh observations bracket its publication and both price and odds have stayed within the screening thresholds. The worker checks Hyperliquid HIP-4 and Polymarket independently. A measured price range of at least 0.5% of the starting price or a Yes midpoint range of at least 2 percentage points on either venue vetoes a quiet reading, including reversals. Prices and odds must be sampled within 60 seconds of each other and on the same side of publication. A usable series includes a baseline, a sample at least a minute after publication and no gap over 12 minutes. A ten-minute cadence can miss shorter swings. These observations establish neither causation nor a trading advantage.

For BTC, ETH, SOL and HYPE the worker reuses the saved hour of Hyperliquid one-minute perp closes. It measures the high-to-low range of all closes starting at the last full minute at or before publication, divided by that starting price. Even a reversed move of 0.5% disqualifies the story before scoring. A fresh, complete hour can also supply the price side of a Polymarket pair if a mark or reference series cannot align. Each book then uses the last completed close at its timestamp, on the same side of publication. A missing book still means no pair. HIP-4 still requires its original synchronized marks. Trade closes, marks and spot references are measured independently.

A minute check needs a full minute after publication to confirm a quiet price. The saved range expires within 12 minutes of its last close. When a full minute series is unavailable, the original mark and reference checks remain available without a minute label. The check runs once per asset and publication timestamp per batch. It shares the existing scoring queues, requests and schedule. Coverage counts checked news windows before the final evidence filters, including stories that may never qualify.

The authenticated production cron passes the `polymarketPairs` switch from `deployment-mode.json` under the existing lease, low-usage and scoring gates. Set `RAREBIRD_POLYMARKET_PAIRS=false` to disable it independently. The worker refreshes the Gamma catalog once when upgrading from the three-asset snapshot, then at most hourly. One Polymarket batch per run reads at most 15 active books across eight assets. The two-hour news search includes all eight on each pass. The original four public Hyperliquid perps are unchanged. The worker uses four additional private marks from the same response. Both requests share an eight-second deadline, with a 512 KB limit per response and no retries. User traffic adds no sampling or scoring calls.

| Polymarket market | Eligible assets | Rule |
| --- | --- | --- |
| Daily threshold | BTC, ETH, SOL, XRP | Binance noon ET closing price above the strike, Yes side |
| Daily direction | SOL, XRP, DOGE, HYPE, BNB | Chainlink 60-second TWAP versus the previous noon ET, Up side |
| Four-hour direction | SOL, XRP, DOGE, HYPE, BNB, ZEC | Chainlink 60-second TWAP versus the start of the active four-hour interval, Up side |

Future contracts can enter the catalog ahead of a rollover. Sampling starts only when their interval opens. Each outcome stays separate. A qualifying range in one liquid contract is enough for pairing unless a measured move in another vetoes it.

A Polymarket book needs a source timestamp at most 60 seconds old, a positive spread no wider than 3 cents and at least 100 shares within 3 cents of each best price on both sides. A contract or token change starts a new series. Each active contract retains at most eight midpoint samples within 70 minutes. During catalog changes or outages the previous series for each contract can still disqualify an already moving story. It cannot confirm calm or supply a baseline for a new contract. Each price comparison uses a single source, either Hyperliquid marks, completed Hyperliquid trades or the saved CoinGecko reference. Coverage distinguishes fresh books from consecutive price-aligned observations. Neither count means a headline qualified. Missing samples cannot establish calm. A failed batch still allows earlier observed swings to disqualify a match.

The current early signal is separate from the count of new AI jobs. The worker rechecks scored news against the latest measurements on each scheduled run. It never repeats a model request for this recheck. An eligible development carries `development.pairing` with the odds venues, observation time and expiry. The label expires after the earliest of 12 minutes from the supporting observation, market expiry or one hour from publication. A missed measurement, an observed swing or failed evidence checks remove the label. The app, API and MCP read the same saved result.

Headline checks can also run with price data alone or insufficient measurements. Neither establishes that the odds are unchanged. The second TypeSafe request only considers distinct, active, material developments and reserves each report once per asset. A new price alone cannot start another assessment. If a later batch detects a swing, the reviewed story stays available as moving with its original scores.

Coverage notes count copies, weak matches, older reports and observed moves excluded from that run’s incoming and retained reports. A source may return the same story again, so these counts cannot be added across runs. Only eligible matches awaiting scores contribute to the pending count. A request with an unresolved paid reservation stays unscored and cannot retry automatically. Unscored matches leave the queue at one hour, including syndicated copies of an older original. Scored evidence retains the twelve-hour cutoff.

The attention feed separates request health (`news_succeeded` of `news_requests`), matching for the requested assets (`matching_status`), overall worker health (`worker_status`) and display limits (`eligible_discoveries`, `truncated`). The unscored total (`pending_mappings`) includes `reserved_unscored` matches with an earlier reservation and no saved score. These are withheld without automatic retries. A complete matching pass can still have limited results or missing sources. Fresh reporting can lead the app while price and odds samples are unavailable. This does not establish that the market has yet to react.

One shared conditional lease prevents concurrent batches from duplicating inference. Reads retain the twelve-hour evidence cutoff and never start collection or scoring. Preview still refuses live pipeline work. Quote observations keep their original timestamps, including outside equity trading hours.
