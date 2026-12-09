# Five capabilities for people and agents

Rarebird advertises five MCP tools and five primary REST operations. The transport is still `https://www.rarebird.network/api/mcp` (Streamable HTTP); the REST base is `https://www.rarebird.network/api`.

| Capability | MCP | REST | Input |
| --- | --- | --- | --- |
| Search | `rarebird_search` | `GET /v3/search` | `query`, optional `asset_type`, `limit` 1–20 and `offset` |
| Attention | `rarebird_attention` | `GET /v3/attention` | Optional `asset=equity|crypto`, `beat_id`, `limit` 1–50 |
| Asset overview | `rarebird_asset` | `GET /v3/asset` | `asset`: company name, ticker or exact beat_id |
| Evidence feed | `rarebird_feed` | `GET /v3/feed` | `asset`, optional `cursor` for changes or `before` for older evidence |
| Research | `rarebird_research` | `POST /v3/research` | JSON `question`, optional `beat_ids` (1–3), `context=fundamentals|liquidity|risk` |

No account/key is required for public reads. Existing rate limits, key trial/credit policy and retained diagnostics remain in place. The core feed uses the same keyed REST empty/moved check price as legacy news; the ambiguity response is unmetered. This consolidation does not introduce paid inference.

## A shorter integration

```bash
# Find exact identities. Search is database-independent.
curl 'https://www.rarebird.network/api/v3/search?query=AAPL'

# One asset window: price, accepted news, attention and per-section coverage.
curl 'https://www.rarebird.network/api/v3/asset?asset=AAPL'

# Discover what deserves attention, independently of a named ticker.
curl 'https://www.rarebird.network/api/v3/attention?asset=crypto&limit=5'

# Read useful evidence and save the returned cursor.
curl 'https://www.rarebird.network/api/v3/feed?asset=AAPL'

# Ask for an understandable text answer; structured supporting evidence stays available.
curl 'https://www.rarebird.network/api/v3/research' \
  -H 'Content-Type: application/json' \
  -d '{"question":"What changed with Apple, and why does it deserve attention?"}'
```

A shared ticker returns `needs_clarification` with exact candidates before price/news/attention reads. Unknown identities return `not_found`; no substitute asset is fetched. Use an exact returned beat_id to resolve the ambiguity. Catalog availability does not imply market or scoring coverage.

The overview uses existing exact stock adapters or a pinned crypto provider identity; it never substitutes a tokenized wrapper for a stock. Prices retain original observation time/source and can be stale or unavailable. Sections fail independently. It combines saved evidence, not a second model interpretation.

## One feed, including changes

The accepted feed requires original saved identity >= 0.90, relevance >= 0.65 and materiality >= 0.40. Missing required scores and rejected matches are withheld. Null optional judgments remain unknown. Known duplicate reports share a stable accepted source representative. Preserve original report/source IDs, clocks, scores, model and request provenance. These scores are semantic judgments, not price forecasts or verified facts.

Pass `cursor` on the next call for later scoring-completion arrivals. Follow every `has_more` page before advancing. Older collected reporting can arrive when its score completes. For older accepted items, pass `history_cursor` as `before`; these modes cannot be combined. Cursors are operation/asset-bound and expire after seven days. The default feed is latest-day evidence; expired reporting is not replayed by a live-feed cursor.

Coverage is explicit and bounded. Empty/partial evidence is not proof of no developments. Public core reads never invoke inference, retry paid work, collect, notify, monitor or trade.

## Compatibility and advanced readers

[Complete compatibility route inventory](API_COMPATIBILITY.md).

`tools/list`, `/v2/tools` and the API root advertise only the core interface. The old MCP names remain callable with their existing input/output shapes; `/v2` routes support existing app screens and integrations. They are compatibility interfaces, not additional recommended starting points. Legacy names and prefixes are still dispatched. No endpoint was deleted or forced into a different legacy response shape.

| Previous task | Core replacement |
| --- | --- |
| Topic/catalog lookup | Search |
| Combined asset/reference lookup | Asset overview |
| News, changes, short briefs and grouped reporting | Feed (optional cursor), or Research for a text answer |
| Separate scored-feed browsing | Feed includes original saved Jev judgments; raw comparisons remain diagnostic |
| Discovery, opportunities, spotlight and screen-specific entry points | Attention for the main discovery flow; specialist readers remain compatible |
| User questions/investment explanation | Research |
| Batch watch cursors | Existing batch compatibility read remains available; core Feed handles one exact asset per call |
| Explicit fast collection control | Operator/advanced compatibility interface; absent from five read-only tools |

Complete retained candidate graphs remain at `GET /v2/events`. Complete retained TypeSafe requests/results remain at `GET /v2/typesafe-data`, including rejected mappings, pending/failed attempts and explicit missing legacy payloads. These diagnostic routes retain their raw semantics and seven-day retention. Their cursors cannot be used with the filtered feed.

MCP clients may cache tool definitions: reconnect to refresh the five-tool list. Existing clients calling old names continue to work. A legacy raw REST cursor requires a fresh core-feed baseline.

The live website docs, landing agent section, README, `skill.md`, `llms.txt` and `auth.md` describe the same five capabilities. Detailed historical feature guides remain available for operators and existing integrations.


Attention includes `news_discoveries` alongside its existing `ranking`. News discovery reads the worker's saved, bounded latest-day Jev evidence independently of the asset assessment batch. It requires identity >= 0.90, relevance >= 0.65, materiality >= 0.40, novelty >= 0.50 and original model/request/scoring provenance. It withholds ambiguous cross-market ticker headlines and routine forecast/target commentary. Each entry carries the exact asset, original report and scores, publication/collection/scoring times, heuristic priority and publication-based expiry. Missing price data does not hide this reporting and does not imply an unpriced opportunity. There are still five public capabilities; no new model call or collection occurs on a read.
