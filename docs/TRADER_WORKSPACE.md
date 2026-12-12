> Historical PostgreSQL implementation. This playbook does not configure the current runtime. See [Vercel snapshots](VERCEL_SNAPSHOTS.md) and do not start its retired workers or migrations.

# Trader workspace

`/app` opens `/app/stocks`. Stocks default to Apple; crypto defaults to Bitcoin. Search or choose an asset to replace the entire window. Exact catalog IDs separate stocks, coins and shared tickers. A CoinGecko selection is matched by both its name and symbol before any news or judgments are attached. Unmatched coins keep their quote and explicitly lack news coverage.

Desktop uses one viewport: a watchlist, asset quote and measurements, a paginated headline list, an always-open source/provenance inspector and filing coverage. There are no event/prediction tabs, accordions or separate lifecycle drawers. Longer source/watch lists scroll within their region. Narrow screens stack the same information vertically rather than shrinking it into unreadable columns.

## Evidence displayed

- Quotes retain provider, instrument, observation time, price kind and change window. A scoring-time market snapshot is explicitly separate from the latest quote. Missing prices and histories stay missing.
- Stock measurements include relative move against SPY, volume, spread, baseline and screening state. Held, expired and stale records do not become active setups.
- Collected latest-day headlines render independently of the TypeSafe read. A model backlog or outage must not remove available reporting. Each service retains its own status.
- TypeSafe identity and relevance always belong to the selected exact asset and report. Excluded mappings do not enter the asset news list. Review and unscored retrieval candidates remain labeled. Null is not zero; these probabilities do not predict price direction or returns.
- Same-development and duplicate probabilities belong to a specific compared report pair. Model/hash, published, collected and scored timestamps remain visible alongside the selected report. Original links, related sources and scoring-time market context are retained.
- Exact repeated publisher records and completed complete-link same-event comparisons consolidate repeated story rows across loaded groups. Shared words or a transitive A–B–C chain cannot establish an unscored A–C relationship. Uncompared reports can remain separate.

## Complete TypeSafe processing data

The asset window includes a TypeSafe AI data list and an always-open call inspector. Selected-asset scope includes candidate mappings even when rejected, every retained pair comparison, and calls on older publications. This is separate from the current asset news list's identity and freshness filters. All processed assets is explicitly labeled as global engine activity; if an asset has no retained calls, the window opens that global view rather than hiding the engine.

Each call exposes all saved judgments, original source evidence, requested/returned model, provider request ID/hash, status, timestamps and measured tokens. Full JSON state/questions and validated response are saved for new provider attempts and can be copied together. Historical event calls show retained per-job judgments and source/market evidence with original payloads explicitly marked not recorded. Older manual usage-only attempts expose their retained accounting metadata; their missing questions and payloads are not invented. Failed and pending attempts preserve input when captured and never show fabricated answers. Pagination reaches older calls without starting inference.

`GET /api/v2/typesafe-data` reads that same retained data; optional exact `beat_id`, `limit` (1–20) and returned `before` cursor control paging. A candidate asset is not an accepted identity. Reads include failed, pending and rejected results, not just materialized event groups. Authorization headers, API keys and provider error bodies are never captured.

Public UI requests are GETs. They do not start collection, evaluate a model, retry paid jobs, notify or trade. Existing manual REST evaluation and background processing are unchanged. The Copy data button includes the loaded asset evidence and metadata; it is a bounded snapshot rather than a complete history.
