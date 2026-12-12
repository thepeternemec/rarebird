> Historical PostgreSQL implementation. This playbook does not configure the current runtime. See [Vercel snapshots](VERCEL_SNAPSHOTS.md) and do not start its retired workers or migrations.

# Feed collection for AI agents

Rarebird's core job is to collect identifiable source observations and make them usable by agents. Start with the original reporting or measurements, retain their timestamps, and distinguish missing coverage from an empty result.

## Five public capabilities

Use `rarebird_search` / `GET /v3/search` for identities; `rarebird_attention` / `GET /v3/attention` for discovery; `rarebird_asset` / `GET /v3/asset` for price + useful news + attention; `rarebird_feed` / `GET /v3/feed` for accepted scored evidence and later cursor arrivals; and `rarebird_research` / `POST /v3/research` for clear answers. [Core contract and compatibility](CORE_API.md).

These are the only five capabilities advertised over MCP and primary REST discovery. The older interfaces described below remain compatibility and source-adapter references. New integrations use the core feed, including its cursor, instead of separate news/changes/brief/story tools.

## Reporting and incremental reads

The bundled catalog contains 2,116 asset topics: 1,528 US-listed equities, 502 crypto assets, and 86 index, commodity, bond and ETF topics. Default news collection uses English-language Google News RSS and is scheduled every ten minutes.

## Source-first crypto lane

The catalog path is asset-first: one query per topic, so cost grows with the catalog. Crypto also gets a source-first lane — a fixed list of crypto-native publisher feeds fetched once per run and mapped to every asset a headline actually names. It runs before the catalog sweep, has its own 20-second budget, and a failing publisher never stops the others or the sweep. `RAREBIRD_CRYPTO_FEEDS=off` disables it; `RAREBIRD_CRYPTO_FEED_BUDGET_MS` bounds it.

Current publishers: CoinDesk, Cointelegraph, Decrypt and U.Today (their public RSS). Headlines keep the publisher as `source` and the feed item id as `provider_uri`; the existing window, cleanup and per-topic dedupe rules apply unchanged.

Mapping is conservative and one-way — a headline can attach to at most three assets:

- The **longest non-overlapping name wins**, so "Bitcoin Cash" never also tags Bitcoin.
- A name shared by several assets is dropped rather than assigned to all of them.
- Bare tickers are never matched as prose. Only explicit forms do: `$SOL`, `SOL/USDT`, or `(SOL)`.
- Labels that are ordinary English words (Cash, Safe, Four, Just, Genius, Optimism, …) additionally require an explicit market form or an identifying noun ("CASH token", "Optimism network"). A crypto publisher writes about crypto constantly, so mere topical context cannot tell "Is Safe (for Now)" from the Safe token.

A mapping is still only a candidate. The existing TypeSafe identity question decides whether a headline really refers to that exact asset, and unattributed prose scores low there. Coverage of very small coins remains sparse: a coin named by an English word needs the author to write its ticker. The normal news view is a bounded recent window, not a complete historical archive or a full-article feed. A successful source check can find no matching reports.

| Task | MCP tool | REST read |
| --- | --- | --- |
| Resolve an asset | `rarebird_topics` | `GET /api/v2/topics?q=…` |
| Establish a feed baseline | `rarebird_news` (accepted TypeSafe evidence) | `GET /api/v2/news?beat_id=…` (raw candidates) |
| Read later arrivals | `rarebird_changes` (scoring-completion cursor) | `GET /api/v2/changes?beat_id=…&cursor=…` (raw ingestion cursor) |
| Check multiple asset cursors | `rarebird_watch` | `POST /api/v2/watch` |
| Read grouped reporting | `rarebird_stories` | `GET /api/v2/stories?beat_id=…` |
| Inspect recorded developments | `rarebird_discovery` | `GET /api/v2/discovery` |

MCP ticker reads are deliberately selective: `rarebird_news`, changes, watch, brief, stories and legacy summary accept only saved latest-day mappings with identity >= 0.90, relevance >= 0.65 and materiality >= 0.40. News items include original `judgments` (identity, relevance, nullable novelty/favorable/adverse and original materiality, model, scoring time and request hash). Scores are semantic judgments, not price forecasts. Null values remain unknown; unscored and rejected candidates are withheld. Unknown materiality is withheld, not replaced with a score. There is no novelty floor. Saved duplicate probability >= 0.90 and normalized repeated headlines are suppressed in favor of the earliest accepted source, including across scored-event pages. Uncompared reports can still repeat.

Read `coverage`: candidate, scored, eligible, rejected and unscored counts cover the latest-day window, before deduplication and page limits. Empty/partial evidence is not a no-news claim. Changes use scoring completion (exact database microseconds plus source-ID tie-breaker), so a previously collected report can arrive when Jev finishes. Save `cursor` for `rarebird_changes` or watch; pass `history_cursor` as `before` to `rarebird_news` to read older accepted reports. Do not mix history, raw REST or MCP changes cursors; pre-change raw cursors need a new MCP baseline.

`rarebird_scored_feed` applies the same acceptance and duplicate gates before event pagination and retains original event IDs/versions, remaining comparisons and provenance. REST `/v2/events` and `/v2/typesafe-data` remain complete candidate diagnostics within retention, including rejected mappings and failed/pending attempts. REST news/brief/stories retain their existing candidate contracts. Public reads never run Jev; this filtering change adds no model calls.

Resolve `beat_id` before reading. A ticker can identify both a company and a coin. Keep cursors bound to that asset, process every page before advancing, and use the newest returned cursor. An expired cursor requires a new baseline rather than silent gap repair. Follow the [agent error-handling guide](../AGENTS.md).

Publisher time describes the report. Indexing and first-recorded times describe when Rarebird received or recorded evidence; they do not establish when every agent could first have seen it. Preserve whichever fields the endpoint provides. Source counts and grouped headlines are not independent verification.

## Market and issuer sources

| Collection | Available reads | Boundary |
| --- | --- | --- |
| US-share reference prices | `GET /api/v2/stock-quotes?beats=…` | Alpaca IEX or entitled SIP; original observation time and quote/trade kind remain visible. A retained price is not a fresh execution quote. |
| Stock screening observations | `rarebird_stock_screener` / `GET /api/v2/stock-screener` | Catalog US-equity universe (~1,528), SPY comparison and regular-session data checks; news catalog membership does not imply screening coverage. |
| Crypto price snapshots | `GET /api/v2/markets`, `rarebird_prices`, `rarebird_market` | Provider-specific ranked coverage or tracked baskets; check source, freshness and observation times. |
| Funding and liquidity | `rarebird_signals` / `GET /api/v2/signals` | Separate funding, DEX and stablecoin observations; parts can fail independently. |
| Sentiment, TVL and chain state | `rarebird_market`, `rarebird_fear_greed`, `rarebird_chain` | Different sources and refresh policies. These are observations, not forecasts. |
| Official issuer evidence | `rarebird_catalysts` / `GET /api/v2/catalysts` | Four-issuer SEC pilot: NVIDIA, Apple, Microsoft and Alphabet. Filing metadata is distinct from reporting and market expectations. |

These utilities do not share a universal event schema, cursor or stored feed journal. Some reads use provider caches, while scheduled workers persist reporting and selected market observations. Inspect each response's actual fields instead of assuming the same collection or retention behavior everywhere.

## Scheduling and agent control

Catalog collection runs on its existing schedule. Public feed reads do not opt an asset into faster collection, configure notifications or start a worker.

For NVIDIA, Apple, Microsoft, Alphabet, Bitcoin and Ethereum, an explicit request can start a one-minute news session lasting fifteen minutes. Sessions never auto-renew. Keep cancellation tokens private. [Collection controls](COLLECTION.md).

The optional stock setup webhook delivers lifecycle events to a configured operator receiver. It is not a general subscription service for every feed. Cursor reads remain the standard integration path for news arrivals.

## Collection quality priorities

The [roadmap](https://github.com/thepeternemec/rarebird/issues/189) prioritizes identity coverage, provider health, idempotent ingestion, duplicate/revision handling, source and receipt timestamps, gap recovery, and incremental agent reads. Future adapters and broader coverage must publish their actual limits and operational evidence before being described as available.

Useful collection metrics include last successful check, failed/deferred requests, observed source delay, unmatched assets, duplicates, new records and replay gaps. A collection schedule alone does not prove freshness or low latency.

The project does not promise a prediction-model integration, future price estimates or trading returns. Existing stock screening and source-grounded research are supporting consumers of the collected evidence.

## Source and integration guides

- [Worker implementation](../apps/worker/src/ingest-news.ts)
- [Public API and tool contracts](../packages/contracts/src/news.ts)
- [Agent integration and cursor behavior](../AGENTS.md)
- [API examples](../examples/README.md)
- [Development and provider setup](DEVELOPMENT.md)
- [Current capability boundaries](STATUS.md)
