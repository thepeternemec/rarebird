> Historical PostgreSQL implementation. This playbook does not configure the current runtime. See [Vercel snapshots](VERCEL_SNAPSHOTS.md) and do not start its retired workers or migrations.

# Crypto catalog reference prices

## Coverage and identities

`GET /api/v2/markets` now returns the mapped crypto catalog rather than only the first 50 ranked coins. `data.coverage` is `catalog` for the expanded source and `tracked_basket` for the reduced fallback.

The bundled catalog contains 502 crypto identities. A frozen CoinGecko ID registry links **468** using a unique normalized provider-name plus symbol pair in the official `/coins/list` response retrieved on 2026-12-03. The registry records the source URL, retrieval time, version and snapshot SHA-256. This is provider-list identity evidence, **not independent chain/contract verification**.

**34 identities remain unlinked**: 24 have ambiguous provider matches and ten have no matching name/symbol pair. A ticker, market-cap rank, guessed slug or first search result must never resolve them. For example, multiple provider tokens can be called Dash/DASH or Stable/STABLE. Resolving these requires additional project/contract evidence and a separately reviewed registry update.

Runtime joins use the pinned provider ID only. Catalog `beat_id` still identifies news and saved evidence; CoinGecko `id` still identifies prices, navigation and crypto saved lists. Provider display names/symbols remain provider facts. Name drift does not silently move a quote to a different catalog identity. Cross-market ticker collisions do not link equities to tokens.

## Wire shape

The existing sourced envelope remains: `source`, `source_url`, `fetched_at`, `ttl_seconds`, `freshness`, and `data.assets`. Each returned asset retains its provider ID, name, symbol, nullable price/market cap/volume/changes, global provider rank when supplied, icon, observation time and bounded seven-day series. Linked rows additionally carry `beat_id` and their batch `fetched_at`.

`data.catalog_coverage` contains:

- `total`: catalog crypto identities.
- `mapped`: identities with a noncolliding pinned provider ID.
- `returned`: accepted rows actually returned, including rows with null prices.
- `quoted`: accepted rows with a non-null price; **not a claim that every observation is current**.
- `unmapped`: catalog beat IDs without a supported pinned identity.
- `missing`: mapped beat IDs omitted or unusable in a successful provider batch.
- `unavailable`: beat IDs whose catalog batch failed. This is not evidence that the asset does not exist. Reduced fallback quotes may still cover a subset of these identities.

Missing prices and changes remain null, not zero. An actual source-supplied zero is not invented. Fetch time never replaces observation time. No rank, hourly change or history is manufactured for the reduced basket.

At the initial direct-source verification on 2026-12-03 at 20:52 UTC, the provider returned **468/468 mapped quotes**, with **458 observations within ten minutes**, no missing rows and no failed batches. These are point-in-time measurements, not an ongoing availability guarantee.

## Fetching and cost controls

The pinned 468 IDs are requested in two deterministic batches of at most 250 IDs, matching the [CoinGecko markets endpoint limit](https://docs.coingecko.com/demo/reference/coins-markets.md). At most two upstream requests run concurrently. Each batch has an independent 120-second in-process cache and single-flight deduplication. Cold/noStale failures also back off for 120 seconds; one failed batch does not discard successful batches. An all-batch outage can retain the existing small basket, with explicit reduced coverage and its original timestamps.

These are per-warm-process protections, not a globally distributed provider quota. Serverless cold starts, regions and other API consumers can still increase upstream calls. No API subscription, new credential, database table, price-history writer or cron was added.

The website uses credential-free `/api/public/snapshots/markets` reads. Successful fresh envelopes can be shared by Vercel for at most 20 seconds, clipped to the original provider TTL. Unknown query parameters, credentials, priced operations and stale envelopes do not gain shared cache eligibility. Every cache fill uses the existing origin API limiter; keyed API billing remains canonical. A real edge hit, not a local helper test, is needed to verify deployment caching.

## Freshness and the workspace

The workspace, sidebar, board and signal quotes share observation validation. Nonfinite/missing prices and missing/invalid or excessively future observations cannot appear as usable prices. Observations over ten minutes old, expired batch fetches, stale source envelopes and failed refreshes are explicitly last-available/stale data. Original provider times remain visible.

Crypto polling follows the original basket expiry rather than an independent fixed timer racing that expiry. An HTTP markets read waits for an already-started stale refresh when possible; an actual provider failure preserves explicitly stale data instead of extending its clock. Failed/expired responses retry at a bounded normal cadence. Hidden tabs stop reads; returning to a still-fresh tab does not force another request. Manual refresh bypasses the CDN for its first read, not the bounded upstream provider cache.

The expanded reference prices also feed the existing exact-ID asset market context and bounded attention source. This does not add inference to GET, add model calls on Inspect, change the paid worker's batch/budget controls, turn provider hourly returns into calibrated anomalies, or alter the six-asset quantitative pilot. Partial catalog price coverage is noted separately from news coverage.

## Maintaining the registry

Review a new official provider identity snapshot, retain provenance, and require unique mappings to valid crypto `beat_id`s. Investigate unresolved identities with project/chain/contract evidence rather than choosing the highest-ranked name match. Keep IDs stable across display-name changes; do not delete retained news/model evidence to resolve a provider rename.

Regression coverage checks registry completeness/uniqueness, all 14 cross-market ticker collisions, same-name different IDs, prices beyond the former rank-50 limit, partial outages, single-flight/cooldown behavior, null/future/stale observations, failed refresh retention and provider-clock expiry scheduling.
