<h1 align="center">RAREBIRD</h1>

<p align="center">
  <a href="https://github.com/thepeternemec/rarebird/actions/workflows/ci.yml"><img src="https://github.com/thepeternemec/rarebird/actions/workflows/ci.yml/badge.svg?branch=main" alt="CI" /></a>
  <a href="LICENSE"><img src="https://img.shields.io/badge/license-MIT-18181b?style=flat" alt="MIT license" /></a>
  <a href="docs/ASSET_ENGINE.md"><img src="https://img.shields.io/badge/AI-TypeSafe-18181b?style=flat" alt="Built around TypeSafe AI" /></a>
  <a href="packages/contracts"><img src="https://img.shields.io/badge/contracts-TypeScript-18181b?style=flat" alt="TypeScript contracts" /></a>
  <a href="https://www.rarebird.network/docs/quickstart"><img src="https://img.shields.io/badge/MCP-Streamable_HTTP-18181b?style=flat" alt="MCP: Streamable HTTP" /></a>
</p>

<p align="center">
  <a href="https://www.rarebird.network/app"><strong>Try Rarebird</strong></a> ·
  <a href="https://www.rarebird.network/docs">Documentation</a> ·
  <a href="#quickstart">Quickstart</a> ·
  <a href="#architecture">Architecture</a> ·
  <a href="CONTRIBUTING.md">Contribute</a>
</p>

**Open-source relevance infrastructure for AI agents, built around TypeSafe AI.**

Rarebird collects information from the world, scores its relevance against explicit questions, and makes the evidence and results available to agents through structured interfaces.

We're building a relevance layer for real-time world information: a pipeline that connects source collection, TypeSafe AI judgments, validated output, and agent consumption. **Financial news and market data are the first implemented domain.** Broader source domains are on the roadmap.

## Collect. Score. Validate. Serve.

| Stage | What Rarebird does |
| --- | --- |
| **Collect** | Retrieve source information, resolve known identities, and preserve original links, publication times, collection times, and freshness. |
| **Score** | Ask TypeSafe AI defined questions about identity, relevance, shared developments, and duplicate reporting. |
| **Validate** | Check the model's answer keys and probability bounds, then apply explicit acceptance and review policies. |
| **Serve** | Publish stored evidence and structured results for programmatic use, with pagination, processing states, and provenance. |

The goal is simple: give agents a dependable way to discover relevant information, inspect why it was selected, and decide what to do next.

## Share the discovery

Share a stock or crypto finding with its original assessment time, why-now, uncertainty and source evidence. Add your own perspective in the share composer, then open X or Telegram, copy for Discord, or share through your device. Public discovery links preserve a snapshot for seven days and link back to the current asset view.

[Sharing and retention](docs/SHARING.md)

## Why TypeSafe AI

Rarebird uses **TypeSafe AI's Jev** to evaluate explicit questions over structured source evidence. Each judgment has a defined meaning:

- **Identity:** does this report concern the exact entity being evaluated?
- **Relevance:** does it contain substantive information about that entity's business, network, or market context?
- **Novelty:** does the title suggest new information, within the limits of headline-only evidence?
- **Materiality:** does the reported development appear meaningful to the asset's near-term assessment?
- **Same development:** do two reports describe the same specific occurrence?
- **Duplication:** do the reports substantially repeat the same reported information?

The adapter validates the exact answer-key set and every probability before accepting a response. Shared TypeScript contracts and Zod schemas define the tool inputs and key response boundaries. Application policies route accepted, review, and excluded results.

A score travels with its meaning and provenance. Source reports keep their original attribution; model judgments keep the compared entities or reports, model identity, scoring time, and request metadata. Unscored probabilities stay `null`, and failed attempts remain visible.

[TypeSafe integration](docs/ASSET_ENGINE.md) · [Scoring and evidence](docs/EVENT_FLOW.md) · [Shared contracts](packages/contracts/src)

## Built for agents

- **Incremental consumption.** Resolve a supported identity, establish a news baseline, and read subsequent arrivals with a saved cursor. Use the same feed with a saved cursor for later evidence; legacy batch reads remain compatible.
- **Traceable relevance.** Inspect the source evidence, model judgments, routing decisions, and saved comparisons behind a selected item.
- **Explicit data states.** Fresh, stale, pending, failed, held, and unavailable results remain distinguishable so an agent can handle them deliberately.
- **Inspectable AI history.** Read every retained TypeSafe judgment, including rejected mappings and older source reports. New calls retain full JSON input and validated output; historical payload gaps are explicitly labeled.
- **Programmatic interfaces.** MCP and REST share five capabilities: search, attention, asset overview, feed and research. REST additionally exposes complete TypeSafe request history.
- **A human inspection surface.** The app brings sources, market observations, TypeSafe data, and metadata into stock and crypto windows.

**Reading stored TypeSafe results never starts model inference.** Background scoring is operator-controlled; manual evaluation is an explicit REST operation.

## Quickstart

### Connect an agent with MCP

Add this URL to an MCP client that supports **Streamable HTTP**:

```text
https://www.rarebird.network/api/mcp
```

Public reads require no account or API key. Try:

> Use Rarebird to find recent NVIDIA reporting. Include original sources, publication times, collection freshness, and the cursor for checking later arrivals.

| Task | MCP tool | REST operation |
| --- | --- | --- |
| Find an exact company or crypto identity | `rarebird_search` | `GET /v3/search` |
| Discover what deserves attention | `rarebird_attention` | `GET /v3/attention` |
| Open price, useful news and attention together | `rarebird_asset` | `GET /v3/asset` |
| Read accepted scored evidence, now and later | `rarebird_feed` | `GET /v3/feed` |
| Ask a question; receive a clear text answer | `rarebird_research` | `POST /v3/research` |

Five advertised tools, five primary REST operations. Asset selectors accept a name, ticker or exact beat_id; ambiguous symbols return candidates. Feed includes saved Jev scores and uses the same endpoint with a cursor for later arrivals. [Core API and compatibility](docs/CORE_API.md).

[MCP setup](https://www.rarebird.network/docs/quickstart) · [Agent contract](AGENTS.md) · [Examples](examples/README.md)

### Read evidence and relevance over REST

```bash
curl 'https://www.rarebird.network/api/v3/search?query=nvidia&limit=5'
curl 'https://www.rarebird.network/api/v3/asset?asset=NVDA'
curl 'https://www.rarebird.network/api/v3/feed?asset=NVDA'
curl 'https://www.rarebird.network/api/v3/attention?asset=crypto&limit=5'
curl 'https://www.rarebird.network/api/v3/research' \
  -H 'Content-Type: application/json' \
  -d '{"question":"What changed with NVIDIA, and why does it deserve attention?"}'
```

For later arrivals, pass the saved cursor to the same `/v3/feed` endpoint. Useful evidence requires original saved identity ≥0.90, relevance ≥0.65 and materiality ≥0.40; rejected/unscored matches and known duplicates are omitted. Coverage remains explicit and may be partial. Scores are semantic judgments, not price forecasts. Raw retained diagnostic records remain available through `/v2/events` and `/v2/typesafe-data`. Older endpoints and MCP names remain callable for existing integrations, outside the five-capability interface.

### Evaluate a batch on your own instance

After [local setup](docs/DEVELOPMENT.md) and server-side `TYPESAFE_API_KEY` configuration, explicitly request identity and relevance judgments for collected headlines:

```bash
curl 'http://localhost:3000/api/v2/asset-engine' \
  -H 'Content-Type: application/json' \
  -d '{"beat_id":"b_bb964843350e","limit":10}'
```

This POST runs a bounded model evaluation and consumes the configured provider allowance. The GET examples above read stored data. [Evaluation contract and controls](docs/ASSET_ENGINE.md).

## First domain: financial information

The current adapters collect financial reporting and market observations. The same collection, relevance, validation, and delivery design guides future source integrations.

| Area | Implemented scope |
| --- | --- |
| **News catalog** | 2,116 asset identities: 1,528 US-listed equities, 502 crypto assets, and 86 index, commodity, bond, and ETF topics |
| **TypeSafe scoring** | Bounded stored candidates evaluated for identity, relevance, novelty, materiality, same-development relationships, and duplicate reporting |
| **Market observations** | Provider-specific stock and crypto prices, breadth, liquidity, sentiment, and chain readings |
| **Official records** | NVIDIA, Apple, Microsoft, and Alphabet filing pilot |
| **Stock screening** | Catalog US equities versus SPY, with measured conditions and setup lifecycles; requires configured market-data access |

Catalog size describes supported identities. Actual coverage comes from each response's status, timestamps, and source information. Catalog news collection is scheduled every **10 minutes**; market-data workers and utilities have their own refresh policies. Broader source domains and lower-latency collection are development directions. News records currently contain headline metadata and source links.

[Collection and cadence](docs/COLLECTION.md) · [Current feeds](docs/FEEDS.md) · [Spotlight algorithm](docs/MARKET_SPOTLIGHT.md)

## Architecture

```mermaid
flowchart LR
    sources["Source information"] --> collect["Collect and normalize"]
    collect --> store[(PostgreSQL)]
    store --> score["TypeSafe AI relevance scoring"]
    score --> validate["Validate answers and apply policies"]
    validate --> store
    store --> api["MCP + REST: scored feed and spotlight"]
    api --> agents["Your agents"]
    api --> app["Inspection workspace"]
```

Collection and scoring run independently of stored reads. PostgreSQL retains source observations, judgments, processing history, and supporting market records. The Next.js app hosts the inspection interface and Hono API.

| Workspace | Responsibility |
| --- | --- |
| [`apps/worker`](apps/worker) | Source-provider adapters, collection, identity matching, and normalization |
| [`apps/api`](apps/api) | TypeSafe integration, relevance and routing policies, evidence retrieval, MCP/REST, and supporting market features |
| [`apps/web`](apps/web) | Inspection workspace, documentation, API mount, and authenticated scheduled routes |
| [`packages/contracts`](packages/contracts) | Shared types, schemas, tool definitions, and supported identity catalog |
| [`packages/db`](packages/db) · [`db`](db) | PostgreSQL access, durable records, schema, and migrations |

[Architecture guide](docs/ARCHITECTURE.md) · [Documentation index](docs/README.md)

## Self-host and develop

Use **Node.js 22 or 24** and npm:

```bash
git clone https://github.com/thepeternemec/rarebird.git
cd rarebird
npm ci
npm run build
npm test
npm run dev
```

Open [localhost:3000](http://localhost:3000). The interface, build, and standard tests run without provider credentials. Populated local feeds require PostgreSQL and a collector. TypeSafe evaluation uses a server-only `TYPESAFE_API_KEY`.

Start with [`.env.example`](.env.example) and the [development guide](docs/DEVELOPMENT.md) for database setup, migrations, collection, and optional services. CI verifies the workspace build, unit suite, persistence against disposable PostgreSQL, and rendered desktop/mobile interfaces.

## Help build the relevance layer

- **Source adapters:** additional providers and, over time, information domains beyond finance.
- **Relevance evaluation:** labeled identity collisions, substantive relevance, shared developments, and duplicate reporting.
- **Collection reliability:** revisions, deduplication, source failures, freshness, and cursor continuity.
- **Typed interfaces:** stronger contracts, validation, provenance, and interoperable agent examples.
- **Relevance policies:** evaluation methods and more topic- or task-specific scoring policies.

Start with the [contribution guide](CONTRIBUTING.md), [report a bug](https://github.com/thepeternemec/rarebird/issues/new/choose), or [propose an improvement](https://github.com/thepeternemec/rarebird/discussions).

---

<p align="center">
  <a href="https://www.rarebird.network">Website</a> ·
  <a href="https://www.rarebird.network/docs">Docs</a> ·
  <a href="CONTRIBUTING.md">Contributing</a> ·
  <a href="SECURITY.md">Security</a> ·
  <a href="CODE_OF_CONDUCT.md">Code of conduct</a> ·
  <a href="LICENSE">MIT license</a>
</p>

Ask a stock or crypto question on [Rarebird](https://www.rarebird.network), or call `rarebird_research` over MCP. The response leads with a plain-language explanation; supporting evidence is available on request. [Answer flow and validation](docs/ANSWERS.md).
