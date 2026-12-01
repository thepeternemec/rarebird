# Rarebird

**An open-source prediction engine for markets, built on TypeSafe AI.**

[![CI](https://github.com/thepeternemec/rarebird/actions/workflows/ci.yml/badge.svg)](https://github.com/thepeternemec/rarebird/actions/workflows/ci.yml)
[![License: MIT](https://img.shields.io/badge/License-MIT-blue.svg)](LICENSE)

[Jev engine setup](docs/PREDICTIONS.md) · [News and market data](docs/FEEDS.md) · [Agent integration](AGENTS.md) · [Open app](https://www.rarebird.network/app/stocks) · [Contributing](CONTRIBUTING.md)

Rarebird is being built to turn financial news and market data into explicit, testable predictions. Its prediction layer uses **TypeSafe AI's Jev** to evaluate questions and return typed probabilities. Collected reporting, source provenance, asset identities and market observations form the evidence foundation.

The product centers on a question: **What is likely to happen, over what time horizon, and based on which evidence?** Users will be able to ask market questions and explore example predictions. Each prediction should expose its resolution criteria, evidence, timestamps and uncertainty so its outcome can later be checked.

## Prediction engine

The current backend accepts a binary future-event question, a finite time horizon and observable yes/no resolution criteria. It resolves the asset, reads fresh collected headlines and sends one typed request to Jev. Code checks question eligibility and evidence relevance before publishing the event estimate.

A result includes:

- Yes and no probabilities, with an explicit uncertain range.
- The forecast window and criteria for checking the outcome.
- The source headlines, publisher links and publication times supplied to Jev.
- The returned model version, token usage and evidence limitations.
- A clear clarification or missing-evidence state when no estimate can be published.

**Implementation status:** the first Jev integration evaluates collected headlines. Market data is already available elsewhere in Rarebird, but has not yet been added to the Jev request. A user question interface, example prediction cards, stored prediction history, automatic outcome resolution and calibration evaluation are planned. The backend already provides three unevaluated example requests.

Estimates are labeled `unvalidated_model_estimate`. Their accuracy on future market events has not been established; model probabilities alone do not demonstrate forecasting skill or profitable trades.

### Set up Jev

Set `TYPESAFE_API_KEY` as a server-only environment variable in the Vercel project, then deploy the engine code. The default model is pinned to `jev-1.14.0`; `TYPESAFE_MODEL` can override it. Existing database configuration supplies collected reporting.

```bash
# Read configuration status and three example requests; this does not run Jev.
curl 'https://news-beat.vercel.app/api/v2/predictions'

# Evaluate a question after the engine is deployed and configured.
curl 'https://news-beat.vercel.app/api/v2/predictions' \
  -H 'Content-Type: application/json' \
  --data '{
    "question": "Will NVIDIA announce an increase in its revenue guidance during the forecast window?",
    "horizon_hours": 720,
    "resolution": {
      "yes": "NVIDIA publicly raises its revenue guidance during the forecast window.",
      "no": "No public increase in NVIDIA revenue guidance is announced by the deadline."
    }
  }'
```

Explicit POST requests send the question and bounded headline evidence to TypeSafe and consume provider credits. A missing key or insufficient evidence produces no prediction. Example requests contain no invented probabilities. The engine is currently REST-only; the existing MCP tools expose supporting news, market data and research.

[Configuration, response states and examples](docs/PREDICTIONS.md)

## News and market data

Prediction depends on the evidence it receives. Rarebird collects stock and crypto reporting and exposes it alongside market observations through MCP and REST. It preserves asset identities, original sources, publication and collection times, freshness and coverage.

| Input | Available evidence | Coverage and limits |
| --- | --- | --- |
| Stock and crypto reporting | Original headlines, publisher links, publication times, freshness and cursor-based arrivals | Bundled news catalog: 1,528 US-listed equities and 502 crypto assets. Coverage varies by asset; headline metadata, not full article text. This is the current Jev input. |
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

Agents can also request source-grounded research, read issuer filings, or inspect developing stock setups. The deterministic stock screener covers a versioned S&P 500 snapshot of 503 securities versus SPY. It preserves setup IDs, evidence, expiry and observed 15/60-minute outcomes. An optional operator-configured signed webhook delivers setup lifecycle events; connecting MCP does not subscribe an agent to notifications.

Research and screening are separate from Jev predictions. A qualifying stock setup is an observed screening result, not a Jev forecast. Rarebird does not place trades.

[Research](docs/RESEARCH.md) · [Screening methodology](docs/STOCK-SCREENER.md) · [Stock operations and delivery](docs/STOCK-OPERATIONS.md)

## Development priorities

- Connect identified, timestamped market observations to the Jev evidence state.
- Build the user question interface and example prediction cards.
- Store predictions prospectively with fixed horizons and resolution rules.
- Resolve outcomes and measure calibration against simple baselines before making accuracy claims.
- Extend provider coverage while preserving freshness, provenance and reliable collection.

The existing [collection roadmap](https://github.com/thepeternemec/rarebird/issues/189) supports the data foundation. Coverage and planned capabilities remain explicit; a catalog entry does not imply complete market measurements.

## Architecture

| Location | Responsibility |
| --- | --- |
| `apps/worker` | Provider adapters, news collection, matching, normalization and ingestion |
| `apps/api` | Jev prediction engine, evidence retrieval, MCP/REST, research and stock lifecycle storage |
| `apps/web` | Market app, developer documentation, API mount and authenticated collection schedules |
| `packages/contracts` | Typed prediction requests and responses, tool definitions, asset catalog and universe snapshots |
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

Open <http://localhost:3000>. The interface and standard tests can run without provider credentials. Live Jev predictions require `TYPESAFE_API_KEY`; populated feeds and operational collectors require their own configuration. [Local setup](docs/DEVELOPMENT.md).

The refreshed website and market app share accessible dark/light tokens, self-hosted Geist fonts and a compact evidence-first workspace. See the [interface system and migration notes](docs/UI-REFRESH.md) and [rendered browser regression suite](apps/web/e2e/README.md) for styling ownership, asset licenses and local UI checks.

Contributions are welcome in prediction evaluation, question design, market-data integration, provider adapters, collection reliability and agent interoperability.

[Contribution guide](CONTRIBUTING.md) · [Report an issue](https://github.com/thepeternemec/rarebird/issues) · [Security](SECURITY.md) · [Code of conduct](CODE_OF_CONDUCT.md) · [MIT license](LICENSE)
