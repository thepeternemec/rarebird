# Rarebird

**An open interface for real-world data and AI agents, built on TypeSafe AI.**

[![CI](https://github.com/thepeternemec/rarebird/actions/workflows/ci.yml/badge.svg)](https://github.com/thepeternemec/rarebird/actions/workflows/ci.yml)
[![License: MIT](https://img.shields.io/badge/License-MIT-blue.svg)](LICENSE)

[Event flow](docs/EVENT_FLOW.md) · [Asset engine setup](docs/ASSET_ENGINE.md) · [News and market data](docs/FEEDS.md) · [Agent integration](AGENTS.md) · [Open app](https://www.rarebird.network/app) · [Contributing](CONTRIBUTING.md)

Rarebird organizes collected reporting into an **event-first workspace**. TypeSafe AI’s Jev scores asset identity, market relevance, same-event relationships and duplicate reporting. The app displays stored judgments alongside original sources, times and coverage—not invented confidence scores or price forecasts.

## Follow the event flow

Open [Events](https://www.rarebird.network/app) to read grouped reporting, filter topics and inspect report-to-topic and report-to-report probabilities. Source reports remain intact; a likely duplicate is identified rather than deleted. Event titles come from original headlines, not generated summaries. Pending and failed judgments never receive placeholder percentages.

`GET /api/v2/events` reads persisted results without inference. An authenticated, explicitly enabled background worker scores bounded candidates and saves results for subsequent visits. Processing configuration, budget state, timestamps and incomplete coverage are exposed in the response. The 2,116-topic catalog is not a promise that every report or pair has been evaluated. [Setup, cost controls and limits](docs/EVENT_FLOW.md).

## TypeSafe asset engine

Open [the workbench](https://www.rarebird.network/app/engine), select an exact stock or cryptocurrency, inspect the raw collected feed, and explicitly evaluate its titles. Jev returns two probabilities per title: whether it refers to that identity and whether it is relevant to the asset’s business, network or market context. Code routes the result to accepted, review or excluded. Changing thresholds reroutes existing results without another provider call.

The catalog supplies tickers and asset classes; the model cannot invent or rewrite them. The workbench retains sources, timestamps and model metadata, and exports judgments as JSON. It does not automatically assign headlines, send notifications or trade. Semantic accuracy and review thresholds have not been validated against labeled Rarebird outcomes.

`GET /api/v2/asset-engine` discovers configuration. `GET /api/v2/asset-engine/feed?beat_id=` reads a raw feed page without inference. `POST /api/v2/asset-engine` evaluates up to 50 titles per request, subject to server-side provider configuration and bounded rate limits.

```sh
curl https://www.rarebird.network/api/v2/asset-engine \
  -H 'Content-Type: application/json' \
  -d '{"beat_id":"b_7d5acdda6186","limit":24}'
```

Configure `TYPESAFE_API_KEY` as a server-only Vercel environment variable. The model defaults to `jev-1.14.0`; there is no alternate model-provider fallback. [Contract, limits and verification](docs/ASSET_ENGINE.md).

The old future-event prediction endpoint returns HTTP 410. Generative research, the model planner and scheduled generative intelligence are retired. Existing feed collection and deterministic market measurements remain available; old inference history is retained without promoting it as current decisions.

## News and market data

Prediction depends on the evidence it receives. Rarebird collects stock and crypto reporting and exposes it alongside market observations through MCP and REST. It preserves asset identities, original sources, publication and collection times, freshness and coverage.

| Input | Available evidence | Coverage and limits |
| --- | --- | --- |
| Stock and crypto reporting | Original headlines, publisher links, publication times, freshness and cursor-based arrivals | Bundled news catalog: 1,528 US-listed equities, 502 crypto assets, and 86 index, commodity, bond and ETF topics. Coverage varies by asset; headline metadata, not full article text. This is the current Jev input. |
| Market developments | Ranked recorded developments and their source evidence | Catalog news checks and a separate four-issuer filing pilot; publication time and first-recorded time are distinct. |
| Stock prices | Last available trade or close, bid/ask quotes, observation time and feed identity | Alpaca IEX single-exchange coverage or entitled SIP. Prices remain visible outside the regular session. |
| Crypto market data | Price snapshots, market breadth, sentiment, liquidity and chain observations | Provider-specific caches, timestamps, coverage and failure states; inspect each endpoint's contract. |
| Official issuer records | SEC filing metadata and comparable reported financial figures | NVIDIA, Apple, Microsoft and Alphabet pilot. |

Catalog news collection is scheduled every **10 minutes**. An explicitly requested **15-minute** priority session can check one of six supported assets every minute; it expires without automatic renewal. Market utilities use their own source contracts and refresh policies. Collection cadence is a schedule, not a guaranteed delivery latency.

The current news collector uses Google News RSS or the optional NewsAPI provider. RavenPack ingestion is not implemented.

[Feed guide and boundaries](docs/FEEDS.md) · [Collection controls and schedules](docs/COLLECTION.md)

## Connect your agent

Add this remote MCP server in a client that supports Streamable HTTP:

```text
https://www.rarebird.network/api/mcp
```

Public news and market reads require no account or API key. Use `rarebird_topics` to resolve an asset, `rarebird_news` to establish a baseline, and `rarebird_changes` to read later arrivals. `rarebird_watch` checks multiple saved asset cursors in one call. Keep the returned source links and timestamps when presenting evidence.

[MCP quickstart](https://www.rarebird.network/docs/quickstart) · [Agent reference](AGENTS.md) · [Working examples](examples/README.md)

### Read the evidence over REST

```bash
# Resolve the asset and keep its beat_id.
curl 'https://www.rarebird.network/api/v2/topics?q=nvidia&limit=5'

# Read the baseline and save the returned cursor.
curl 'https://www.rarebird.network/api/v2/news?beat_id=b_bb964843350e'

# On a later check, pass that cursor for the same asset.
curl 'https://www.rarebird.network/api/v2/changes?beat_id=b_bb964843350e&cursor=YOUR_CURSOR'
```

Process all pages while `has_more` is true, then retain the latest cursor. An empty page means no new matching items. A failed or stale source check is a different state. Tickers can overlap across companies and coins; use the resolved asset ID rather than guessing from a symbol.

## Research and stock screening

Agents can also request source-grounded research, read issuer filings, or inspect developing stock setups. The deterministic stock screener covers the catalog's ~1,528 US equities versus SPY. It preserves setup IDs, evidence, expiry and observed 15/60-minute outcomes. An optional operator-configured signed webhook delivers setup lifecycle events; connecting MCP does not subscribe an agent to notifications.

Legacy generative research is retired; source evidence and deterministic screening remain available. A qualifying stock setup is an observed screening result, not a Jev forecast. Rarebird does not place trades.

[Research](docs/RESEARCH.md) · [Screening methodology](docs/STOCK-SCREENER.md) · [Stock operations and delivery](docs/STOCK-OPERATIONS.md)

## Development priorities

- Evaluate semantic identity and relevance against labeled headlines and entity collisions.
- Improve feed coverage, provenance, freshness and duplicate handling.
- Build reviewed agent workflows on typed judgments and explicit policies.
- Add more identified market-data coverage without conflating observations with forecasts.

## Architecture

| Location | Responsibility |
| --- | --- |
| `apps/worker` | Provider adapters, news collection, matching, normalization and ingestion |
| `apps/api` | TypeSafe semantic asset engine, evidence retrieval, MCP/REST, research and stock lifecycle storage |
| `apps/web` | Market app, developer documentation, API mount and authenticated collection schedules |
| `packages/contracts` | Typed asset judgments and routing policies, tool definitions, asset catalog and universe snapshots |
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

Open <http://localhost:3000>. The interface and standard tests can run without provider credentials. Live TypeSafe headline evaluation requires `TYPESAFE_API_KEY`; populated feeds and operational collectors require their own configuration. [Local setup](docs/DEVELOPMENT.md).

The refreshed website and market app share accessible dark/light tokens, self-hosted Geist fonts and a compact evidence-first workspace. See the [interface system and migration notes](docs/UI-REFRESH.md) and [rendered browser regression suite](apps/web/e2e/README.md) for styling ownership, asset licenses and local UI checks.

Contributions are welcome in semantic accuracy evaluation, question design, market-data integration, provider adapters, collection reliability and agent interoperability.

[Contribution guide](CONTRIBUTING.md) · [Report an issue](https://github.com/thepeternemec/rarebird/issues) · [Security](SECURITY.md) · [Code of conduct](CODE_OF_CONDUCT.md) · [MIT license](LICENSE)
