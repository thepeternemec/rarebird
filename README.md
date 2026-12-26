<h1 align="center">RAREBIRD</h1>
<p align="center"><strong>Find developing stock and crypto stories. See how prices and prediction markets have reacted.</strong></p>
<p align="center">
  <a href="https://www.rarebird.network/app">Open Rarebird</a> ·
  <a href="docs/CORE_API.md">MCP &amp; REST</a> ·
  <a href="docs/VERCEL_SNAPSHOTS.md">Architecture</a> ·
  <a href="docs/DEVELOPMENT.md">Development</a>
</p>

**Market attention** brings news discoveries and market moves into one feed. Rarebird uses Jev from TypeSafe AI to match reports to the right stock or coin and score relevance, novelty and materiality. For supported assets, it compares prices around publication with contract odds on Polymarket or Hyperliquid.

[Compare markets](https://www.rarebird.network/app/markets) shows Kalshi and Polymarket Yes asks for supported outcomes. Filter the board by Fed decision, NBA champion or U.S. presidential nomination. Check the signed gap, observation times and settlement rules before comparing venues. [Coverage and matching rules](docs/PREDICTION_OPENINGS.md#comparing-odds) explain why some contracts stay separate.

[Crypto 15m](https://www.rarebird.network/app/markets#crypto-15m) compares bids and asks for BTC, ETH, SOL, XRP, BNB, DOGE, HYPE and ZEC in the same 15-minute window. Rarebird checks both venues every minute and shows the Polymarket Up ask minus the Kalshi Yes ask. Quotes disappear at market close or after 90 seconds, whichever comes first. Check the timestamp and both books. The venues use different price indexes and can settle differently.

Choose **Watch live** for streaming quotes while the tab is visible. A live gap requires two fresh books for the same window, observed within three seconds of each other. If a venue’s stream is unavailable, Rarebird labels its five-second price checks. The separate minute comparison stays available. [Live feed setup and usage limits](docs/VERCEL_SNAPSHOTS.md#watch-live)

Open a finding to check the source, when the story broke, what moved and what to verify next. Agents can read the same evidence, scores and expiry times through MCP or REST.

## Reading a signal

| Finding | What Rarebird observed |
| --- | --- |
| **Developing** | A fresh, material report passed the news filters. The market reaction may still be unknown. |
| **Price watch** | Sampled prices stayed quiet around publication. Comparable odds are unavailable. |
| **Early signal** | Both price and contract odds stayed within the quiet range across the available samples. |
| **Moving** | Rarebird detected a market move near the report. The timing alone cannot establish cause. |

For example, a protocol announces an upgrade. If the coin's one-minute closes stay quiet but the relevant contract has no recent odds, the finding can qualify for **Price watch**. It needs comparable odds before it can become an **Early signal**.

A price swing of **0.5%** or an odds swing of **2 percentage points** rules out an early pairing, even if it reverses. For early news pairings, Rarebird samples odds every ten minutes and uses one-minute Hyperliquid closes where available. Moves between samples can go unseen. An early signal describes the observations so far. It cannot tell you whether the next move will be up or down.

## Connect an agent

Point a Streamable HTTP MCP client at `https://www.rarebird.network/api/mcp` or call the REST API directly. All five operations are public, read-only and available without an API key. They reuse saved results, so a request adds no model calls.

```sh
curl -fsS 'https://www.rarebird.network/api/v3/attention?asset=crypto&limit=5'
```

```sh
curl -fsS 'https://www.rarebird.network/api/v3/research' \
  -H 'Content-Type: application/json' \
  -d '{"question":"What’s developing in stocks?"}'
```

| Task | MCP tool | REST example |
| --- | --- | --- |
| Resolve a ticker or name | `rarebird_search` | `GET /api/v3/search?query=AAPL` |
| Find developing stories and movers | `rarebird_attention` | `GET /api/v3/attention?asset=crypto` |
| Inspect one asset and its news | `rarebird_asset` | `GET /api/v3/asset?asset=AAPL` |
| Follow scored evidence with a cursor | `rarebird_feed` | `GET /api/v3/feed?asset=AAPL` |
| Get a plain-language answer | `rarebird_research` | `POST /api/v3/research` |

- **Resolve identity.** If a symbol matches several assets, select the exact `beat_id` returned by search.
- **Check freshness.** In `news_discoveries`, look for `development.pairing` and check its own `valid_until`. A `price_watch` uses minute closes and a `sample_watch` uses less frequent observations. Neither establishes what happened to odds.
- **Read coverage.** Compare `coverage.news_succeeded` with `coverage.news_requests`. Even if every source responded, matches may still await scoring or the response may be truncated. An empty result can mean limited coverage.

See the [interface contract](docs/CORE_API.md) for cursors, expiry and error handling.

## How a story reaches the feed

```mermaid
flowchart TD
  N[Publisher feeds and topic searches] --> F[Match assets and filter duplicates and recaps]
  X[Optional public X posts] --> I[Private Agent Reach inbox] --> F
  F --> J["TypeSafe AI · Jev"]
  J --> A[Market attention]
  P[Stock and crypto prices] --> A
  O[Polymarket and Hyperliquid odds] --> A
  A --> S[Private Vercel Blob snapshot]
  S --> U[Rarebird app]
  S --> M[MCP tools]
  S --> R[REST API]
```

**Scoring.** The feed requires identity ≥ 0.90, relevance ≥ 0.65 and materiality ≥ 0.40. Developing stories must also be less than an hour old, with novelty ≥ 0.70 and materiality ≥ 0.55. The evidence includes the source, timestamps, model and request hash. Jev scores measure the report's fit and significance. They do not estimate the probability of a price move.

**Optional X coverage.** An operator can run [Agent Reach](docs/AGENT_REACH.md) outside Vercel to sample selected public accounts. Accepted posts pass stricter checks and retain an **Unverified post** label and a link to the original. Publisher collection runs independently.

**Low usage.** A dedicated worker checks 15-minute crypto contracts with two shared quote requests per minute, a contract lookup each quarter hour when coverage is complete, and no AI calls. The main feed refreshes every ten minutes. In low-usage mode each main refresh allows up to eight new asset matches and two TypeSafe AI requests. X can use at most two of those eight matches. Reads enforce a rolling twelve-hour evidence window, even if collection stops. The runtime uses private Blob storage and caches without a PostgreSQL server. [Storage, retention and cost controls](docs/VERCEL_SNAPSHOTS.md#retention)

## Run locally

Use Node.js 22 or later. Builds and offline tests require no database or provider credentials.

```sh
npm ci
npm run check
npm run dev
```

Collection and scoring are off by default. For local configuration, copy [`.env.example`](.env.example) to `apps/web/.env.local`. See the [development guide](docs/DEVELOPMENT.md) for the workspace layout and test workflow.

[Contributing](CONTRIBUTING.md) · [Security](SECURITY.md) · [MIT license](LICENSE)
