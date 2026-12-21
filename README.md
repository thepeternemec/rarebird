<h1 align="center">RAREBIRD</h1>
<p align="center">Type-safe market intelligence for people and autonomous agents.</p>
<p align="center"><a href="https://www.rarebird.network">Website</a> · <a href="docs/VERCEL_SNAPSHOTS.md">Architecture</a> · <a href="docs/CORE_API.md">Agent interface</a> · <a href="docs/DEVELOPMENT.md">Contribute</a></p>

Rarebird joins stock and crypto prices with source-linked reporting, then asks TypeSafe AI's Jev which developments deserve attention. Structured schemas, explicit identity checks, original scores and expiring evidence let agents inspect the reasoning instead of trusting an unexplained number.

**Free early access:** [stocks](https://www.rarebird.network/app/stocks), [crypto](https://www.rarebird.network/app/crypto) and [five MCP/API capabilities](https://www.rarebird.network/docs/quickstart). The market runtime uses Vercel, with a rolling twelve-hour evidence window. Sign-in and billing remain disabled.

## Small runtime, useful evidence

- **Vercel Functions + private Blob.** One bounded batch every ten minutes. No PostgreSQL server, connection pool, database migrations, minute workers or polling leases.
- **12-hour working memory.** Current news and judgments replace the previous snapshot. Reads enforce the cutoff even when collection stops. Original observation times are preserved for last available prices.
- **Score once, read many times.** Only new candidate jobs are evaluated. Exact headline copies and validated duplicate comparisons reduce repeated evidence. Public reads never collect or call a model.
- **Evidence before price movement.** Novel, material reporting can enter News discoveries without a measured price move. A quiet or missing measurement is never presented as proof that news is unpriced.
- **[Optional social leads](docs/AGENT_REACH.md).** Agent Reach samples public X and Reddit posts. Jev screens them within the existing budget. Accepted posts keep their original link and an unverified label.
- **One shared result.** Stock/crypto windows, MCP and REST consume the same saved Jev assessments, sources, coverage and expiry.

```mermaid
flowchart LR
  N[Publisher feeds and rotating topic searches] --> B[One ten-minute batch]
  R[Optional Agent Reach collector] --> I[Private social inbox] --> B
  P[Identified stock and crypto prices] --> B
  B --> J[Schema-validated Jev judgments]
  J --> S[Private Blob: current rolling snapshot]
  S --> C[Cached read layer: 12-hour cutoff]
  C --> U[Stock and crypto workspace]
  C --> A[Five MCP and REST capabilities]
```

## Five capabilities

| Purpose | MCP | REST |
| --- | --- | --- |
| Resolve an exact identity | `rarebird_search` | `GET /api/v3/search` |
| Discover what deserves attention | `rarebird_attention` | `GET /api/v3/attention` |
| Price, useful news and attention together | `rarebird_asset` | `GET /api/v3/asset` |
| Useful scored evidence and later arrivals | `rarebird_feed` | `GET /api/v3/feed` |
| A clear answer to a market question | `rarebird_research` | `POST /api/v3/research` |

The future MCP address remains `https://www.rarebird.network/api/mcp`. These operations are unavailable publicly while the launch pause is enabled. [Read the interface contract](docs/CORE_API.md).

Useful feed evidence requires saved identity ≥0.90, relevance ≥0.65 and materiality ≥0.40. A company and coin sharing a ticker require clarification. Source URLs, publication/receipt/scoring times and model request hashes stay attached; missing data stays missing. Jev scores are semantic judgments and investigation priorities, not calibrated probabilities of future returns.

## Develop without a database

```sh
npm ci
npm run check
npm run dev
```

Node.js 22 or later. Builds and tests require no database or provider credentials. The system tests exercise a real MCP client, the strict Jev adapter with an offline transport, concurrent schedulers, ambiguous paid-call outcomes, duplicate evidence, late scoring and expiration. No live model calls are made.

Copy [`.env.example`](.env.example) to `apps/web/.env.local` for optional local configuration. Collection and scoring are **disabled by default**, and preview deployments cannot run the production pipeline. See [development](docs/DEVELOPMENT.md) and [operating the snapshot runtime](docs/VERCEL_SNAPSHOTS.md).

## Tradeoffs we keep visible

The new engine uses measured snapshot returns and provider-supplied 24-hour context. It does not reproduce the retired minute-bar z-score/relative-volume engine, seven-day backtests, account-credit ledger, Telegram worker or full-article verification. Coverage is bounded: the bundled 2,116-topic catalog is an identity catalog, not a promise that every asset has current observations.

Twelve hours is the **serving window**. Active batches prune and replace current evidence. Vercel Blob's minimum native TTL is one day, so stopped-worker/provisional/share files can physically remain until native cleanup; they cannot be served after their application cutoff. Tiny coordination/spend receipts contain no original article or price history and are retained across UTC budget boundaries. [Retention and cost details](docs/VERCEL_SNAPSHOTS.md#retention).

The app and agent endpoints are public. The build has no Supabase dependency. Sign-in, API-key issuance, account credits and Stripe billing are disabled.

MIT licensed. Contributions improving identity precision, evidence quality and bounded resource use are welcome. [Retired implementation](docs/RETIRED_CODE.txt) remains recoverable from Git history.
