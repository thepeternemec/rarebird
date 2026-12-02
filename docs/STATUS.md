> Current release: generative research and scheduled generative intelligence are retired. Source evidence and deterministic market measurements remain available. Use the [TypeSafe asset engine](ASSET_ENGINE.md) for headline identity and relevance judgments. Earlier generation descriptions below are historical compatibility context.

# Feed coverage and capability boundaries

Updated 30 November 2026. This describes implementation scope; deployment readiness is reported by the live API.

The bundled news catalog contains **2,116 topics**: 1,528 US-listed equities, 502 crypto assets, and 86 index, commodity, bond and ETF topics. News-catalog coverage is separate from the catalog-equities stock-screening universe (1,528 US equities).

| Component | Implemented behavior | Boundary |
| --- | --- | --- |
| News collection | Scheduled catalog checks, source-linked headlines, asset matching and cursor-based arrivals | Ten-minute schedule and a bounded recent window; per-asset freshness and source availability vary |
| Market and issuer feeds | Stock/crypto price and reference utilities; four-issuer SEC evidence pilot | Provider-specific coverage, cache and persistence behavior; no universal feed cursor |
| Stock screener | Catalog US equities (~1,528) versus SPY; Alpaca bars/quotes; deterministic relative-strength and participation checks | Regular session, 66 aligned-minute baseline; IEX or entitled SIP coverage |
| Setup lifecycle | Stable IDs, updates, holds, invalidation, expiry and frozen 15/60-minute observations | Reference observations, not executed trades |
| Agent integration | MCP, REST, cursor replay and optional signed webhook outbox | Webhook delivery needs a configured receiver and actual acknowledgements |
| News and research | Stock/crypto catalog, source-linked reporting, grouping, question research and supporting market utilities | Headline metadata and explicit per-source freshness/coverage limits |

Check `/api/v2/stock-screener` or run `npm run stocks:doctor -- --json` for source readiness, scan freshness and notification configuration.

[Feed guide](FEEDS.md) · [Collection controls](COLLECTION.md) · [Stock methodology](STOCK-SCREENER.md) · [Activation](STOCK-OPERATIONS.md)
