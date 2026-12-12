> Historical PostgreSQL implementation. This playbook does not configure the current runtime. See [Vercel snapshots](VERCEL_SNAPSHOTS.md) and do not start its retired workers or migrations.

# Market spotlight: measured gainers, losers and scored context

`GET /api/v2/spotlight?asset=equity|crypto&limit=5` and MCP `rarebird_spotlight` return the same typed result. MCP `rarebird_scored_feed` reads a useful latest-day subset of persisted source reports and TypeSafe judgments from `/api/v2/events` (identity >= 0.90, relevance >= 0.65, materiality >= 0.40, known duplicates suppressed); use exact `beat_id`, `limit` and the returned `before` cursor. Connecting an agent now includes the scored evidence path, not only raw news.

## Observations first

Stocks use stored five-minute returns across available US-equity coverage. Crypto uses one-hour percentage changes from the existing CoinGecko market adapter. Daily context is crypto's rolling 24-hour return or stocks' change versus prior close, explicitly distinguished. Short-term windows lead when available. If no valid short returns exist, the entire class uses its labeled daily fallback; horizons never mix within a ranked list.

Stock daily context is bounded to at most 100 candidates from measured movers, scored news and the small pilot list, with at most two snapshot batches and a 30-second single-flight cache. This fallback is not a full-market gainers list. Crypto coverage is the existing ranked provider page (or disclosed tracked basket); matching requires both the exact catalog name and symbol. Unmatched assets remain counted. Stock measurements survive snapshot/quote failures independently of news. Return endpoints (`observed_at`) and the quoted reference price (`price_observed_at`, `price_kind`) retain their distinct clocks; snapshot validity is bounded by both. Snapshot expiry is bounded by the earliest returned quote deadline (and at most 60 seconds); the UI refreshes at expiry and hides expired claims. Price timestamps determine freshness, not the fetch time: stocks older than 90 seconds and crypto older than 180 seconds cannot become current movers. Retained prices in the asset window remain available separately.

## Disclosed ranking

Each asset class has separate gainer and loser lanes, ordered by attention score. This is a research attention index among covered assets, not an investment recommendation or calibrated probability.

- `P = abs(return_percent) / (abs(return_percent) + scale)`.
- `scale = max(horizon_floor, median_absolute_covered_return)` with at least 10 valid observations; otherwise use the fixed floor. Floors: 0.1% for five minutes, 0.5% for one hour, 1% for daily context. This is cross-sectional salience, not a historical volatility or statistical-significance test.
- `N` is the strongest accepted, deduplicated and decayed source contribution for that asset. Identity × relevance × novelty × materiality defines report strength. Exact copies and model-supported complete-link relationships prevent duplicate boosts.
- `D` uses the **same strongest original report**: favorable × (1 − adverse) for a gainer, adverse × (1 − favorable) for a loser. Conflicting valence reduces support. A strong report cannot borrow another report's direction.
- `spotlight = 100 × [P + (1 − P) × (0.25N + 0.10ND)]`.

Missing N/D stay null in the response and add no model evidence bonus. They are not zero-probability judgments. Price-only moves remain visible as `unexplained_move`; matched reporting is labeled context, not demonstrated causality. A report published after the measured endpoint contributes no explanation bonus. The formula's coefficients and floors are uncalibrated research policies requiring labeled/outcome evaluation.

## News retention and decay

The new spotlight reads 24 hours of original publication history, avoiding the abrupt four-hour cliff. Each report's half-life is `2 + 10 × novelty × materiality` hours (2–12h). Its weight is `2^(-age_hours / half_life)`. Material, novel developments decay more slowly; ingestion or scoring time never rejuvenates an old article. Reports outside 24 hours, or with future/missing publication times, remain excluded from this current context.

The legacy `/v2/attention` four-hour default remains compatible. Explicit `window_hours=24` selects adaptive decay and `method=asset-attention-v2`; the spotlight uses that policy. Coverage limits, queued/failed work, incomplete model fields and grouping truncation remain visible. A stale worker makes coverage partial rather than erasing already saved evidence.

## Two new Jev questions

1. Does this headline describe a concrete **favorable** asset-specific operational, financial, adoption or network development?
2. Does it describe a concrete **adverse** asset-specific operational, financial, regulatory, security or network development?

Both can be uncertain or high for mixed reporting. A rising/falling price alone does not establish either answer. These are semantic valence questions, not predictions of price direction, magnitude, profit or whether news is already priced in. Price changes remain measured arithmetic. This follows TypeSafe's [atomic questions composed in code](https://docs.typesafe.ai/introduction) approach. [CoinGecko's market contract](https://docs.coingecko.com/reference/coins-markets) supplies the crypto return windows; [Alpaca snapshots](https://docs.alpaca.markets/us/reference/stocksnapshotsingle) supply stock prior-close context.

New event mapping jobs ask six questions (identity, relevance, novelty, materiality, favorable, adverse); report pairs retain two. Historical completed jobs are immutable and are never automatically rescored or recharged. Their new fields are null. The existing lease, one-request/minute cadence, 100-question input cap, optional operator caps and request audit remain in force. GETs and MCP reads never invoke Jev. Market reads may use existing market-data adapters/caches. No notifications or trades are created.

## Verification boundaries

Offline tests cover sign symmetry, independent price/news failures, horizon consistency, stale/future data, duplicate suppression, publication timing, missing legacy valence, atomic report attribution, MCP tool discovery/routing and database persistence. Rendered fixtures use no live provider calls. These prove software behavior, not predictive accuracy or financial performance.
