# Rarebird

Open-source stock screening and market research for AI agents.

[![CI](https://github.com/thepeternemec/rarebird/actions/workflows/ci.yml/badge.svg)](https://github.com/thepeternemec/rarebird/actions/workflows/ci.yml)
[![License: MIT](https://img.shields.io/badge/License-MIT-blue.svg)](LICENSE)

[Documentation](docs/README.md) · [Stock screener](https://www.rarebird.network/app/screener) · [Agent integration](AGENTS.md) · [Contributing](CONTRIBUTING.md)

Rarebird detects developing stock setups, preserves the measurements behind them, and records updates, expiry and forward outcomes. Agents can read the same records through MCP or REST. An optional signed webhook delivers lifecycle events to a configured receiver.

## Stock screening

The stock universe is an observed **S&P 500 snapshot of 503 securities**, compared with **SPY**. Membership is versioned; it is not a historical constituent dataset.

- Screen closed one-minute bars for five-minute relative strength, unusual participation and acceptable spreads.
- Keep detection independent of predictive models and generated explanations.
- Preserve a stable setup ID through detection, holds, invalidation and expiry.
- Freeze reference measurements and record 15- and 60-minute forward outcomes.
- Report missing data, source coverage, timestamps and readiness explicitly.

Alpaca supplies US-share identities, market clock, bars and quotes. IEX covers a single exchange; consolidated SIP data requires the relevant entitlement. Screening needs 66 aligned regular-session minutes to establish its daily baseline.

[Screening policy and lifecycle](docs/STOCK-SCREENER.md) · [Deploy and operate](docs/STOCK-OPERATIONS.md)

## Connect an agent

Add this remote MCP server in a client that supports Streamable HTTP:

```text
https://www.rarebird.network/api/mcp
```

Call `rarebird_stock_screener` to read setups, coverage and lifecycle events. Save `next_cursor`, pass it as `after`, and continue while `has_more`. Deduplicate event IDs and check the latest version, status and expiry before downstream use. Connecting MCP does not subscribe an agent to notifications.

The equivalent public REST reads are:

```bash
curl 'https://www.rarebird.network/api/v2/stock-screener'
```

For webhooks, configure a receiver and signing secret using the [delivery guide](docs/STOCK-SCREENER.md#receive-signed-lifecycle-notifications).

[Agent reference](AGENTS.md) · [Integration examples](examples/README.md) · [Connection guide](https://www.rarebird.network/docs/connect#stock-screener)

## Data feeds

All existing feed integrations remain available: headlines, interpreted events, discoveries, filings, financial statements, market bars, order books, quotes, funding, DEX volume, stablecoin supply, sentiment, TVL and chain observations.

The catalog includes stock and crypto research alongside the S&P 500 screener. Coverage and freshness vary by source. Each feed record retains provenance and an availability window; a feed being present does not establish that a model uses it.

[News collection](docs/COLLECTION.md) · [Research](docs/RESEARCH.md) · [Market methodology](docs/QUANTITATIVE.md)

## Architecture

| Location | Responsibility |
| --- | --- |
| `apps/web` | Next.js app, API mount and scheduled routes |
| `apps/api` | REST/MCP handlers, detection, lifecycle storage and model publication |
| `apps/worker` | Collection, matching and ingestion |
| `packages/contracts` | Schemas, catalogs, tool definitions and universe snapshot |
| `packages/db`, `db` | PostgreSQL access, schema and migrations |

[Architecture](docs/ARCHITECTURE.md) · [Capability boundaries](docs/STATUS.md)

## Development

Use Node.js 22 or 24 and npm.

```bash
git clone https://github.com/thepeternemec/rarebird.git
cd rarebird
npm ci
npm run build
npm test
npm run dev
```

Open <http://localhost:3000>. The interface and standard tests can run without provider credentials. Populated data and operational workers require configuration.

For stock activation, configure Alpaca and PostgreSQL, deploy the stock detector, then run:

```bash
npm run stocks:doctor -- --json
```

This check reads status only. It does not create setups or send test notifications. An unconfigured delivery receiver or disconnected worker produces an unfinished check.

[Local setup](docs/DEVELOPMENT.md) · [Operations](docs/STOCK-OPERATIONS.md)

## Contribute

Contributions are welcome in data quality, point-in-time evaluation, provider adapters, agent interoperability, accessibility and documentation. Start with a reproducible issue or a focused pull request.

[Contribution guide](CONTRIBUTING.md) · [Report an issue](https://github.com/thepeternemec/rarebird/issues) · [Security](SECURITY.md) · [Code of conduct](CODE_OF_CONDUCT.md) · [MIT license](LICENSE)
