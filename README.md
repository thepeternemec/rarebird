# Rarebird

**Eyes on the financial markets for autonomous AI agents.**

[![CI](<https://github.com/thepeternemec/rarebird/actions/workflows/ci.yml/badge.svg>)](<https://github.com/thepeternemec/rarebird/actions/workflows/ci.yml>)
[![License: MIT](<https://img.shields.io/badge/License-MIT-blue.svg>)](<LICENSE>)

[Explore Rarebird](<https://www.rarebird.network/app>) · [Connect your agent](<https://www.rarebird.network/docs/quickstart>) · [Documentation](<docs/README.md>) · [Contribute](<CONTRIBUTING.md>)

Rarebird is an open-source, AI-powered platform that gives autonomous agents eyes on the financial markets. We're developing a **real-time screening engine for emerging opportunities across stocks and crypto**, bringing together market data, news and predictive models so agents can identify what deserves attention—and inspect the evidence behind it.

The goal is reliable AI agents in real-world financial applications: not another stream of opaque recommendations, but structured information an agent can validate, question and use within explicit policies.

**Today:** source-linked stock and crypto data, TypeSafe semantic judgments, and a deterministic US-equity screener are implemented. **In development:** broader cross-asset predictive screening. Current TypeSafe probabilities describe relationships in reporting, not future prices or the likelihood of a profitable trade. Deployment readiness and coverage depend on configured providers; check each response's status.

## Built around type-safe AI

Agents need more than persuasive prose. Rarebird is built around **structured schemas, validated inputs and outputs, and traceable evidence**. Catalog identities keep a stock distinct from a coin with the same ticker. TypeSafe AI's Jev scores defined semantic questions; code validates the returned probabilities and applies explicit routing policies. Original sources, timestamps and model provenance remain available for inspection.

Our target signal contract is a defined structure with supporting data, a meaningful confidence level and an expiration. **That is a design goal, not a claim about every current record.** Stock setups already carry lifecycle states and expiry; TypeSafe judgments carry semantic probabilities. Raw feeds and other market observations have their own contracts. Missing scores stay missing, and stale evidence must not be presented as current.

Schema validation makes outputs inspectable; it does not establish their truth or predictive accuracy. Semantic accuracy and review thresholds still need evaluation against labeled Rarebird outcomes.

## What you can use today

| Capability | What it provides | Important boundary |
| --- | --- | --- |
| **Stock screening** | Developing relative-strength setups across the catalog's ~1,528 US equities versus SPY, with evidence, lifecycle updates, expiry and observed 15/60-minute outcomes | Deterministic screening, not AI price forecasts. Requires configured Alpaca IEX or entitled SIP data; read per-stock holds and coverage. |
| **Stock and crypto reporting** | Source-linked headlines, asset identities, publication times, freshness and cursor-based arrivals across a 2,116-topic catalog | Headline metadata, not full articles. Catalog membership does not guarantee fresh reporting or market-data coverage. |
| **Market and issuer evidence** | Stock quotes, crypto prices, sentiment, liquidity and chain observations; a four-issuer SEC filing pilot | Provider-specific coverage and refresh policies. Observations are not execution quotes or proof of causality. |
| **TypeSafe semantic analysis** | Probabilities for asset identity, market relevance, same-event relationships and duplicate reports | Model judgments about reporting—not verified facts, price forecasts or calibrated accuracy guarantees. |
| **Agent interfaces** | MCP and REST reads, typed tool definitions, incremental news retrieval and stock lifecycle cursors | Connecting an agent does not start a worker, subscribe it to notifications or authorize trades. |

Catalog news collection is scheduled every **10 minutes**, not streamed in real time. An explicitly requested **15-minute** priority session can check one of six supported assets every minute. Stock screening supports one-minute scheduled scans or a separately deployed streaming worker that evaluates closed minute bars. Neither mode guarantees end-to-end delivery latency. See [collection controls](<docs/COLLECTION.md>).

Explore the [stock screener](<https://www.rarebird.network/app/screener>), [feed guide](<docs/FEEDS.md>), [screening methodology](<docs/STOCK-SCREENER.md>) and [current capability boundaries](<docs/STATUS.md>). Optional signed stock lifecycle webhooks require an operator-configured receiver; see [stock operations and delivery](<docs/STOCK-OPERATIONS.md>).

## Connect your agent

Add this remote MCP server in a client that supports Streamable HTTP:

```text
https://www.rarebird.network/api/mcp
```

Public news and market reads require no account or API key. Start with these tools:

- `rarebird_topics` — resolve an exact asset identity.
- `rarebird_news` — read a baseline and save its cursor.
- `rarebird_changes` — retrieve later arrivals; `rarebird_watch` checks multiple saved asset cursors.
- `rarebird_stock_screener` — inspect stored stock setups, coverage and lifecycle events.

Keep source links and timestamps when presenting evidence. Check freshness, coverage, status and any expiry before using a result.

### Or use REST

```bash
# Resolve the asset and keep its beat_id.
curl 'https://www.rarebird.network/api/v2/topics?q=nvidia&limit=5'

# Read the baseline and save the returned cursor.
curl 'https://www.rarebird.network/api/v2/news?beat_id=b_bb964843350e'

# On a later check, pass that cursor for the same asset.
curl 'https://www.rarebird.network/api/v2/changes?beat_id=b_bb964843350e&cursor=YOUR_CURSOR'

# Inspect stock-screening status, coverage and stored setups.
curl 'https://www.rarebird.network/api/v2/stock-screener'
```

Process all pages while `has_more` is true, then retain the latest cursor. An empty page means no new matching items; a failed or stale source check is a different state. Stock lifecycle reads use their own `next_cursor` and `after` parameters, separate from news cursors.

[MCP quickstart](<https://www.rarebird.network/docs/quickstart>) · [Agent reference](<AGENTS.md>) · [Working examples](<examples/README.md>)

## Inspect the evidence layer

Event grouping is supporting infrastructure: it helps agents distinguish new reporting from repeated coverage without discarding original sources. `GET /api/v2/events` reads persisted candidate groups and TypeSafe judgments without inference. An authenticated, bounded background worker scores candidates when configured. Uncertain relationships remain separate; groups are not verified events. See [event flow, setup and limits](<docs/EVENT_FLOW.md>).

For manual evaluation, open the [TypeSafe workbench](<https://www.rarebird.network/app/engine>), select an exact asset and inspect its raw feed. An explicit POST evaluates up to 50 titles for identity and relevance:

```sh
curl https://www.rarebird.network/api/v2/asset-engine \
  -H 'Content-Type: application/json' \
  -d '{"beat_id":"b_7d5acdda6186","limit":24}'
```

The operator must configure server-only `TYPESAFE_API_KEY`; the default model is `jev-1.14.0`, with no alternate provider fallback. GET reads do not invoke a model. [Asset engine contract and verification](<docs/ASSET_ENGINE.md>).

The old future-event prediction endpoint returns **HTTP 410**. Generative research, the model planner and scheduled generative intelligence are retired. [Legacy research](<docs/RESEARCH.md>) returns evidence-only output, not a new model answer. Event scoring does not restore those models, send notifications or place trades. Rarebird does not execute trades or claim demonstrated trading returns.

## Where we're going

- **Cross-asset screening:** extend beyond the deterministic stock screener toward real-time opportunity detection across stocks and crypto, with predictive models evaluated before operational claims.
- **Reliable signal contracts:** develop evidence-backed schemas with explicit confidence semantics, validity windows and invalidation rules.
- **Better evidence:** expand identified market-data coverage, improve ingestion reliability and preserve provenance through duplicates and revisions.
- **Measured model quality:** test semantic judgments on labeled examples and evaluate prospective screening outcomes without confusing observations with executable profit.
- **Agent-ready workflows:** make signals straightforward to inspect and consume through MCP and APIs, with explicit policies and human oversight where needed.

## Develop locally

Use Node.js 22 or 24 and npm:

```bash
git clone https://github.com/thepeternemec/rarebird.git
cd rarebird
npm ci
npm run build
npm test
npm run dev
```

Open <http://localhost:3000>. The interface and standard tests can run without provider credentials. Populated feeds need PostgreSQL and collection configuration; live TypeSafe evaluation and stock screening need their respective provider credentials. Follow the [local setup guide](<docs/DEVELOPMENT.md>).

| Location | Responsibility |
| --- | --- |
| [Worker](<apps/worker>) | Provider adapters, collection, normalization and ingestion |
| [API](<apps/api>) | TypeSafe semantic analysis, MCP/REST, evidence retrieval and stock lifecycle storage |
| [Web](<apps/web>) | Market app, developer documentation, API mount and authenticated schedules |
| [Contracts](<packages/contracts>) | Typed judgments, routing policies, tool definitions and asset catalog |
| [Database package](<packages/db>) / [schema and migrations](<db>) | PostgreSQL access and persistence |

[Architecture](<docs/ARCHITECTURE.md>) · [Interface system](<docs/UI-REFRESH.md>) · [Browser regression tests](<apps/web/e2e/README.md>)

Contributions are welcome in model evaluation, market-data integration, provider adapters, collection reliability and agent interoperability. Help us build financial intelligence agents can inspect—not just repeat.

[Contribution guide](<CONTRIBUTING.md>) · [Report an issue](<https://github.com/thepeternemec/rarebird/issues>) · [Security](<SECURITY.md>) · [Code of conduct](<CODE_OF_CONDUCT.md>) · [MIT license](<LICENSE>)
