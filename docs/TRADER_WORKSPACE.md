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

Public UI requests are GETs. They do not start collection, evaluate a model, retry paid jobs, notify or trade. Existing manual REST evaluation and background processing are unchanged. The Copy data button includes the loaded asset evidence and metadata; it is a bounded snapshot rather than a complete history.
