# Architecture

Rarebird separates collection, immediate detection and agent reads. PostgreSQL is the durable record for source observations, setup lifecycle events and measured outcomes.

The website, REST API and MCP endpoint share one Next.js deployment. REST is mounted at `/api/v2/*` and MCP at `/api/mcp`. Scheduled routes update stored records; public reads do not start collection. The base database schema is `db/schema.sql`, with stock-worker tables initialized by the authenticated stock workers.

## Runtime boundaries

| Component | Responsibility |
| --- | --- |
| `apps/web` | Next.js interface, Hono API mount, authenticated scheduled routes |
| `apps/api` | REST/MCP, detection rules, episode lifecycle, webhook outbox |
| `apps/worker` | News collection, asset matching and normalization |
| `packages/contracts` | Shared schemas, tool definitions, catalog and S&P 500 snapshot |
| `packages/db`, `db` | PostgreSQL access, schema and migrations |

## Stock setup path

The authenticated one-minute scheduled worker verifies Alpaca instrument identities and reads closed bars, quotes and the market clock. The optional Node streaming runner supplies the same detection pipeline. Deterministic rules evaluate past-only strength, volume, spread and freshness independently of model generation.

A database lease bounds concurrent scans. Each qualifying episode freezes its initial reference, carries a stable ID and records lifecycle changes transactionally with optional delivery outbox entries. Outcomes use first-observed closed bars; missing measurements remain missing. REST and MCP read stored records and project expired or stale measurements into the appropriate hold state.

## Other data and research paths

Stock and crypto news, market observations, issuer filings, research handlers and REST/MCP tools remain available. News collection and explicit question research have their own schedules and cost boundaries; public stored reads do not start collection or generate explanations. See [research](RESEARCH.md) and [market methodology](QUANTITATIVE.md).

## Verification

CI builds the TypeScript workspaces and tests contracts and application behavior. A disposable PostgreSQL job verifies ingestion, event memory and the stock lifecycle. These are implementation checks, not evidence of market performance.
