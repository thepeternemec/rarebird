# Use the engine

The frontend is one consumer of the core. You can also read a saved feed over HTTP or import its collection, matching and signal-selection functions into another workflow in the cloned workspace.

## Choose a starting point

| You need                               | Use                         |
| -------------------------------------- | --------------------------- |
| A working result without configuration | `npm run demo`              |
| A saved feed for another application   | `GET /api/feed?symbol=NVDA` |
| A company identity                     | `GET /api/search?q=NVIDIA`  |
| An API server without the frontend     | `npm run start:api`         |
| Direct access to the engine            | `@rarebird/api/core`        |

The npm commands build the core automatically. Run `npm run build:core` first if you import it directly. The engine is a local workspace package with the original `@rarebird` import path.

## Read without starting collection

Inside the cloned repository, this module reads the local saved snapshot and selects current findings.

```js
import { FileObjectStore, MemoryRepository, buildFeed } from "@rarebird/api/core";

const repository = new MemoryRepository(new FileObjectStore());
const snapshot = await repository.read();
const feed = buildFeed(snapshot, Date.now());

for (const finding of feed.signals) {
  console.log(finding.ticker, finding.headline);
  console.log(finding.market.reaction_percent);
  console.log(finding.evidence.map((report) => report.url));
}
```

The repository is empty until a collection is published. A read returns an explicit unavailable feed. It never collects, scores or writes data. Pass an absolute directory to `FileObjectStore` when embedding the engine outside the repository's normal command locations.

## Public core exports

| Export                                             | Purpose                                                                                                                                   |
| -------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------- |
| `collectMinuteNews(now, fetcher?)`                 | Read the one public source assigned to this UTC minute.                                                                                   |
| `collectNews(round, now, fetcher?)`                | Read five public feeds only. Use `feed.coverage.news_round ?? 0` for the next round.                                                      |
| `collectProviders(previous, now, fetcher?)`        | Collect bounded news, SEC filings and optional stock observations. Calling it deliberately starts provider reads.                         |
| `matchStocks(title)`                               | Resolve company candidates from a headline.                                                                                               |
| `makeReport(title, url, source, publishedAt, now)` | Validate a report, preserve its source and attach company candidates.                                                                     |
| `deduplicate(previous, incoming)`                  | Group duplicate coverage and retain original links, earliest discovery and saved judgments.                                               |
| `buildFeed(snapshot, now, flags?, symbol?)`        | Select accepted findings and enforce evidence expiry.                                                                                     |
| `refreshMemory(repository, config, dependencies?)` | Run one leased collection and optional bounded evaluation, then publish. This is the operator entry point and deliberately performs work. |
| `MemoryRepository(store?, clock?)`                 | Coordinate snapshots, leases and paid-call reservations.                                                                                  |
| `FileObjectStore(directory?)`                      | Store local development snapshots as JSON.                                                                                                |
| `emptyMemory()`                                    | Create an empty, valid in-memory snapshot.                                                                                                |

Import the `Memory`, `Collection`, `RefreshConfig` and `ObjectStore` types from the same module. Feed, report, judgment, quote and signal schemas are available from `@rarebird/contracts`.

## Adapt a source

The collector returns `Collection`, containing reports, quotes, successful source counts, attempted source counts and coverage notes. Use `makeReport` to keep the company's identity and the source timestamps consistent. Validate stock observations with `QuoteSchema` from `@rarebird/contracts`.

`refreshMemory` accepts injected `collect` and `evaluate` functions. Existing behavior tests use this interface to exercise the complete pipeline offline. Keep provider adapters responsible for retrieval and parsing. Keep AI criteria in `scoring.ts` and finding selection in `signals.ts`.

Collection and evaluation are separate operations. Explicitly invoking the library's operator functions performs the configured work. The CLI and hosted refresh handler additionally enforce deployment switches. Use `scoring: false`, `questionCap: 0` and `callCap: 0` for an ingestion-only integration.

## Interpret the result

The terminal and `feed.reports` put developing stories first. The optional `developing_news` flag marks a recent headline or filing for up to 90 minutes from publication. It makes no claim about price action. A grouped story can include up to four additional publisher records in `also_reported_by`, each with its own headline, URL and timestamps. The story counts once in the feed.

`feed.signals` contains accepted findings with evidence and judgments. `feed.reports` also includes retrieval candidates that may be unscored or rejected. Treat a candidate as a proposed match until its judgment passes the acceptance gates.

Every finding includes a ticker, company identity, headline, evidence, judgment and market context. The three finding kinds are `developing`, `market_move` and `news_watch`. Reaction percentages describe the supplied observation window. Semantic ratings describe the reporting. Validate forecasting hypotheses separately against observed outcomes.

The optional minute screen covers qualifying stories under an hour old. Use `coverage.price_check.checked_at` on the unfiltered feed for the last batch time and each quote’s `observed_at` for the actual observation. A three-minute-old minute close can no longer support an early watch.

Inspect `feed.status`, timestamps and `feed.coverage` before using a result. `unavailable` means no published snapshot. `stale` means the collection is older than its freshness window. An empty current feed can be a valid result. It can also have unscored reporting, which remains visible in the coverage counts.

**Worked example (fictional):** Two reports mention one company and two companies respectively. None of these three report/company pairs has a judgment, so `coverage.reports = 2` and `coverage.pending_matches = 3`. A pending match is an unscored pair, not necessarily a queued or billed AI call.

Suppose only one pair reaches the latest price screen. Its quote arrives, but there is no valid pre-publication price: `coverage.price_check.screen.missing_baseline = 1` and `coverage.price_check.comparable = 0`. There are no early signals. The price reaction is unknown, not necessarily flat.

A recent report marked `developing_news` is not an accepted signal with `kind: "developing"`; that requires a qualifying judgment and price evidence. The price check itself can be absent, for example before the first batch or in a ticker-filtered feed.

For detailed thresholds, timing and retention, see [architecture](ARCHITECTURE.md). For credentials, provider entitlements and hosting, see [development](DEVELOPMENT.md).
