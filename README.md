# Rarebird

**Open-source feed collection for AI agents.**

[![CI](https://github.com/thepeternemec/rarebird/actions/workflows/ci.yml/badge.svg)](https://github.com/thepeternemec/rarebird/actions/workflows/ci.yml)
[![License: MIT](https://img.shields.io/badge/License-MIT-blue.svg)](LICENSE)

[Feed guide](docs/FEEDS.md) · [Agent integration](AGENTS.md) · [API examples](examples/README.md) · [Open app](https://www.rarebird.network/app/stocks) · [Contributing](CONTRIBUTING.md)

Rarebird collects stock and crypto reporting and exposes it alongside market observations through MCP and REST. Agents can resolve an asset, read its source-linked feed, check freshness and retrieve new arrivals with a saved cursor.

The focus is dependable collection and usable evidence: correct asset identities, original sources, publication and collection times, clear coverage, and incremental reads. Research and stock screening are supporting views over the available data.

## Connect your agent

Add this remote MCP server in a client that supports Streamable HTTP:

```text
https://www.rarebird.network/api/mcp
```

Public reads require no account or API key. Use `rarebird_topics` to resolve an asset, `rarebird_news` to establish a baseline, and `rarebird_changes` to read later arrivals. `rarebird_watch` checks multiple saved asset cursors in one call. Keep the returned source links and timestamps when presenting evidence.

[MCP quickstart](https://www.rarebird.network/docs/quickstart) · [Agent reference](AGENTS.md) · [Working examples](examples/README.md)

## Read a feed over REST

```bash
# Resolve the asset and keep its beat_id.
curl 'https://www.rarebird.network/api/v2/topics?q=nvidia&limit=5'

# Read the baseline and save the returned cursor.
curl 'https://www.rarebird.network/api/v2/news?beat_id=b_bb964843350e'

# On a later check, pass that cursor for the same asset.
curl 'https://www.rarebird.network/api/v2/changes?beat_id=b_bb964843350e&cursor=YOUR_CURSOR'
```

Process all pages while `has_more` is true, then retain the latest cursor. An empty page means no new matching items. A failed or stale source check is a different state. Tickers can overlap across companies and coins; use the resolved asset ID rather than guessing from a symbol.

## Available feeds

| Feed | What agents can read | Coverage and limits |
| --- | --- | --- |
| Stock and crypto reporting | Original headlines, publisher links, publication times, freshness and cursor-based arrivals | Bundled news catalog: 1,528 US-listed equities and 502 crypto assets. Coverage varies by asset; this is headline metadata, not full article text. |
| Market developments | Ranked recorded developments and their source evidence | Catalog news checks and a separate four-issuer filing pilot; publication time and first-recorded time are distinct. |
| Stock prices | Last available trade or close, bid/ask quotes, observation time and feed identity | Alpaca IEX single-exchange coverage or entitled SIP. Prices remain visible outside the regular session. |
| Crypto market data | Price snapshots, market breadth, sentiment, liquidity and chain observations | Provider-specific caches, timestamps, coverage and failure states; inspect each endpoint's contract. |
| Official issuer records | SEC filing metadata and comparable reported financial figures | NVIDIA, Apple, Microsoft and Alphabet pilot. |

Catalog news collection is scheduled every **10 minutes**. An explicitly requested **15-minute** priority session can check one of six supported assets every minute; it expires without automatic renewal. Collection cadence is a schedule, not a guaranteed delivery latency. [Collection controls and schedules](docs/COLLECTION.md).

Market utilities use their own source contracts and refresh policies. There is no single shared cursor or collection cadence across every provider. [Feed guide and boundaries](docs/FEEDS.md).

## Collection priorities

The [build roadmap](https://github.com/thepeternemec/rarebird/issues/189) focuses on:

- Correct asset matching and transparent per-source coverage.
- Reliable collectors with bounded retries, provider budgets and gap recovery.
- Durable source provenance, publication/receipt times and duplicate handling.
- Consistent freshness, explicit missing data and stable incremental reads for agents.
- Measured collection delay, source failures and operational readiness.

These are development priorities, not promises that every source is continuously streamed or every catalog asset has complete market coverage. An optional [TypeSafe Jev backend](docs/PREDICTIONS.md) evaluates explicit future-event questions against collected headlines. Its estimates are experimental and have not been validated as market forecasts; it is separate from the stock screener.

## Supporting research and stock screening

Agents can request source-grounded research, read issuer filings, or inspect developing stock setups. The deterministic stock screener covers a versioned S&P 500 snapshot of 503 securities versus SPY. It preserves setup IDs, evidence, expiry and observed 15/60-minute outcomes. An optional operator-configured signed webhook delivers setup lifecycle events; connecting MCP does not subscribe an agent to notifications.

These tools do not establish a headline's causality, predict returns or place trades.

[Research](docs/RESEARCH.md) · [Screening methodology](docs/STOCK-SCREENER.md) · [Stock operations and delivery](docs/STOCK-OPERATIONS.md) · [Capability boundaries](docs/STATUS.md)

## Architecture

| Location | Responsibility |
| --- | --- |
| `apps/worker` | Provider adapters, news collection, matching, normalization and ingestion |
| `apps/api` | Feed reads, cursors, MCP/REST, supporting research and stock lifecycle storage |
| `apps/web` | Agent-facing app, API mount and authenticated collection schedules |
| `packages/contracts` | Schemas, tool definitions, asset catalog and universe snapshots |
| `packages/db`, `db` | PostgreSQL access, schema and migrations |

[Architecture](docs/ARCHITECTURE.md) · [Documentation index](docs/README.md)

## Development

Use Node.js 22 or 24 and npm:

```bash
git clone https://github.com/thepeternemec/rarebird.git
cd rarebird
npm ci
npm run build
npm test
npm run dev
```

Open <http://localhost:3000>. The interface and standard tests can run without provider credentials. Populated feeds and operational collectors require configuration. [Local setup](docs/DEVELOPMENT.md).

Contributions are especially useful in provider adapters, identity matching, source quality, deduplication, collection reliability, agent interoperability and documentation.

[Contribution guide](CONTRIBUTING.md) · [Report an issue](https://github.com/thepeternemec/rarebird/issues) · [Security](SECURITY.md) · [Code of conduct](CODE_OF_CONDUCT.md) · [MIT license](LICENSE)
