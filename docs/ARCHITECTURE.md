# Architecture

Rarebird presents collected reporting as an event-first workspace, backed by source collection and agent reads. PostgreSQL is the durable record for source observations, TypeSafe topic/pair judgments and event groups, setup lifecycle events and measured outcomes. Research and stock screening remain supporting consumers.

The website, REST API and MCP endpoint share one Next.js deployment. REST is mounted at `/api/v2/*` and MCP at `/api/mcp`. Scheduled routes update stored records; public reads do not start collection. The base database schema is `db/schema.sql`, with stock-worker tables initialized by the authenticated stock workers.

## Runtime boundaries

| Component | Responsibility |
| --- | --- |
| `apps/web` | Next.js interface, Hono API mount, authenticated scheduled routes |
| `apps/api` | REST/MCP, detection rules, episode lifecycle, webhook outbox |
| `apps/worker` | News collection, asset matching and normalization |
| `packages/contracts` | Shared schemas, tool definitions, catalog and screener universe |
| `packages/db`, `db` | PostgreSQL access, schema and migrations |

## Collection and agent read path

Provider adapters retrieve and normalize source observations. News ingestion resolves asset topics, preserves source/publication and first-receipt times, and stores matching records idempotently. MCP and REST expose baseline reads, incremental changes and batched asset watches over shared contracts. Public reads do not start a collection job.

Market and issuer utilities use their own provider contracts and cache/persistence paths. A universal feed schema or cursor is not assumed. See the [feed guide](FEEDS.md) and [collection controls](COLLECTION.md).

## Persisted semantic event path

An opt-in authenticated worker selects bounded stored-news candidates, preserves immutable originals, obtains TypeSafe identity/relevance and pairwise same-event/duplicate probabilities, and saves judgments with model provenance. It checks a database-backed lease and reserves bounded work before inference. Conservative group acceptance requires direct pair evidence rather than transitive similarity. Unscored and failed candidates do not receive fabricated probabilities.

The main app reads `GET /api/v2/events`. Reads never create model work or refresh external market quotes. Event IDs, versions, original timestamps, processing state and coverage travel with the response. The additive `db/event-flow.sql` migration is applied by `db/migrate.mjs` for setup and by the production-only Vercel build hook `db/migrate-events-production.mjs` before deployment promotion. Preview/local builds skip that hook, and no deployment automatically authorizes paid background scoring. See [event flow operations and limits](EVENT_FLOW.md).

The manual asset-engine POST remains separately explicit and rate limited. The new event layer does not revive retired future-event predictions or generative research, and cannot send notifications or place trades.

## Supporting stock setup path

The authenticated one-minute scheduled worker verifies Alpaca instrument identities and reads closed bars, quotes and the market clock. The optional Node streaming runner supplies the same detection pipeline. Deterministic rules evaluate past-only strength, volume, spread and freshness independently of model generation.

A database lease bounds concurrent scans. Each qualifying episode freezes its initial reference, carries a stable ID and records lifecycle changes transactionally with optional delivery outbox entries. Outcomes use first-observed closed bars; missing measurements remain missing. REST and MCP read stored records and project expired or stale measurements into the appropriate hold state.

## Other data and research paths

Stock and crypto news, market observations, issuer filings, research handlers and REST/MCP tools remain available. News collection and explicit question research have their own schedules and cost boundaries; public stored reads do not start collection or generate explanations. See [research](RESEARCH.md) and [market methodology](QUANTITATIVE.md).

## Verification

CI builds the TypeScript workspaces and tests contracts and application behavior. A disposable PostgreSQL job verifies ingestion, event memory and the stock lifecycle. These are implementation checks, not evidence of market performance.
