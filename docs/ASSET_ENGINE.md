> Historical PostgreSQL implementation. This playbook does not configure the current runtime. See [Vercel snapshots](VERCEL_SNAPSHOTS.md) and do not start its retired workers or migrations.

# TypeSafe asset identity and relevance

The manual workbench matches raw collected news titles to an explicitly selected catalog identity. The main app now centers on the [persisted event flow](EVENT_FLOW.md), which adds opt-in background identity, relevance, same-event and duplicate scoring. TypeSafe Jev is the only active model provider. The old future-event prediction endpoint, generative research, model planner and scheduled generative intelligence remain retired. Original data and audit history are retained; existing news collection and market measurements continue.

## Use the workbench

Open https://www.rarebird.network/app/engine. Select Apple, Bitcoin or another supported catalog asset. The initial read displays collected headlines and available identified market context without calling Jev. Press **Evaluate latest headlines** to request two independent probabilities for each title. Adjust thresholds locally, inspect accepted/review/excluded groups, and export the judgments with source and model metadata. Each older page requires another explicit request.

The engine does not rewrite provider feed membership, create alerts, send messages or place trades. It is the first semantic judgment layer, not a fully automated workflow system.

## API

`GET /api/v2/asset-engine` discovers server configuration, limits and policy. `GET /api/v2/asset-engine/feed?beat_id=b_7d5acdda6186` previews the latest-day Apple feed. GET never calls a model.

```sh
curl https://www.rarebird.network/api/v2/asset-engine \
  -H 'Content-Type: application/json' \
  -d '{"beat_id":"b_7d5acdda6186","limit":24,"thresholds":{"identity":0.85,"relevance":0.7,"review":0.5}}'
```

POST accepts one canonical beat ID. It does not accept a guessed ticker, arbitrary client-supplied evidence or an open-ended prediction question. Stock and cryptocurrency identities remain distinct even when symbols collide. The catalog supplies the market identifier; Jev judges the semantic relationship, rather than inventing a ticker.

`identity_probability` answers whether this title refers to the selected company or cryptocurrency itself. `relevance_probability` answers whether it contains asset-specific business, network or market information. Relevance is not truth, materiality, sentiment, causation or a future return probability. Multiple entities can be mentioned in one title.

Code accepts when both values meet their acceptance thresholds; routes to review when both meet the review floor; otherwise excludes. Defaults are 0.85 identity, 0.70 relevance and 0.50 review. These policy choices are not validated accuracy guarantees.

## Evidence boundaries

Raw records are read before clustering, ranking and the old keyword qualification rules. Upstream collection still uses asset-specific retrieval queries; this cannot discover reports that were never collected. The latest 24-hour window is paged in ingestion-ID order, 24 records by default and at most 50. `feed.next_before_id` continues into older records for the same selected asset; the moving latest-day window and changing upstream collection mean this is not an immutable whole-news snapshot.

Stale collection, invalid/future-dated titles and empty pages cannot produce judgments. Title, source, original link, publication time and first-recorded time remain attached. Sourced market context is included with its provider, instrument, observation time and freshness; it is an observation, not a forecast or causal label. The first crypto quote links cover Bitcoin, Ethereum and Solana; other catalog crypto assets can still have semantic judgments while price coverage is unsupported. Available share context uses identified Alpaca observations for equities and listed funds. Index points, commodity contracts and bond yields are not relabeled as dollar share prices.

## Server and provider limits

Set `TYPESAFE_API_KEY` only in Vercel server environment variables. Optional `TYPESAFE_MODEL` overrides the pinned `jev-1.14.0`. No key reaches the client or evidence payload. The documented direct endpoint is `https://api.typesafe.ai/v1/systemone`; there is no fallback to another AI provider.

The request body is at most 4 KiB. One TypeSafe call contains at most 100 named Noul questions, two per headline. The adapter enforces a 128 KB body/response bound and a 20-second deadline. It validates finite probabilities in [0,1] and the exact answer-key set. Missing or invalid answers fail the entire batch. Provider error bodies and credentials are never echoed. A request hash, request ID when supplied, model name and token usage support inspection.

Paid evaluation reserves a PostgreSQL-backed allowance before the provider call: three per hashed address per minute and thirty deployment-wide. Budget storage failure blocks evaluation. Two evaluations can run concurrently in each process; repeated identical input is shared/cached in that process for five minutes. This is a bounded cache, not durable evaluation storage. Source freshness is checked again on every evaluation. Other existing public read limits still apply.

## Verification

Offline tests cover raw ambiguous titles, exact asset scope, independent routing boundaries, stale/missing evidence, budget failure, provider errors, response shape and probability validation, pagination boundaries, retirement of old models, and browser request/routing behavior. They do not establish semantic accuracy. Before automated assignment, collect labeled examples across entity collisions, common words, aliases and multi-asset headlines, then evaluate held-out errors and review thresholds.
