> Historical PostgreSQL implementation. This playbook does not configure the current runtime. See [Vercel snapshots](VERCEL_SNAPSHOTS.md) and do not start its retired workers or migrations.

# Compatibility API inventory

New users and agents use the [five core capabilities](CORE_API.md). These older routes remain callable for existing app screens and integrations; they are outside the primary API and MCP discovery list. This inventory preserves documentation of every retained route without expanding the five-capability front door. No raw-data or operator endpoint is silently redefined as an accepted user feed.

| Method | Route | State |
| --- | --- | --- |
| GET | `/v2/forecasts` | Retired: HTTP 410 |
| GET | `/v2/btc-pilot` | Retired: HTTP 410 |
| GET | `/v2/kumo-feeds` | Retired: HTTP 410 |
| GET | `/v2/stock-model` | Retired: HTTP 410 |
| GET | `/v2/predictions` | Retired: HTTP 410 |
| POST | `/v2/predictions` | Retired: HTTP 410 |
| GET | `/v2/stock-screener` | Supported compatibility / specialist read or explicit control |
| GET | `/v2/research` | Supported compatibility / specialist read or explicit control |
| GET | `/v2/discovery` | Supported compatibility / specialist read or explicit control |
| GET | `/v2/briefing` | Supported compatibility / specialist read or explicit control |
| GET | `/v2/tokens` | Supported compatibility / specialist read or explicit control |
| POST | `/v2/investment` | Supported compatibility / specialist read or explicit control |
| POST | `/v2/research` | Supported compatibility / specialist read or explicit control |
| GET | `/v2/collection` | Supported compatibility / specialist read or explicit control |
| POST | `/v2/collection` | Supported compatibility / specialist read or explicit control |
| POST | `/v2/watch` | Supported compatibility / specialist read or explicit control |
| GET | `/v2/stories` | Supported compatibility / specialist read or explicit control |
| GET | `/v2/intelligence` | Supported compatibility / specialist read or explicit control |
| GET | `/v2/opportunities` | Supported compatibility / specialist read or explicit control |
| GET | `/v2/catalysts` | Supported compatibility / specialist read or explicit control |
| GET | `/v2/summary` | Supported compatibility / specialist read or explicit control |
| GET | `/v2/brief` | Supported compatibility / specialist read or explicit control |
| GET | `/v2/topics` | Supported compatibility / specialist read or explicit control |
| GET | `/v2/news` | Supported compatibility / specialist read or explicit control |
| GET | `/v2/changes` | Supported compatibility / specialist read or explicit control |
| GET | `/v2/tools` | Supported compatibility / specialist read or explicit control |
| GET | `/v2/agent` | Supported compatibility / specialist read or explicit control |
| POST | `/v2/agent` | Supported compatibility / specialist read or explicit control |
| GET | `/v2/asset-engine` | Supported compatibility / specialist read or explicit control |
| GET | `/v2/asset-engine/feed` | Supported compatibility / specialist read or explicit control |
| POST | `/v2/asset-engine` | Supported compatibility / specialist read or explicit control |
| GET | `/v2/events` | Supported compatibility / specialist read or explicit control |
| GET | `/v2/attention` | Supported compatibility / specialist read or explicit control |
| GET | `/v2/stock-attention` | Supported compatibility / specialist read or explicit control |
| GET | `/v2/typesafe-data` | Supported compatibility / specialist read or explicit control |
| GET | `/v2/spotlight` | Supported compatibility / specialist read or explicit control |
| GET | `/v2/market` | Supported compatibility / specialist read or explicit control |
| GET | `/v2/sentiment` | Supported compatibility / specialist read or explicit control |
| GET | `/v2/tvl` | Supported compatibility / specialist read or explicit control |
| GET | `/v2/prices` | Supported compatibility / specialist read or explicit control |
| GET | `/v2/chain` | Supported compatibility / specialist read or explicit control |
| GET | `/v2/markets` | Supported compatibility / specialist read or explicit control |
| GET | `/v2/token` | Supported compatibility / specialist read or explicit control |
| GET | `/v2/ask` | Supported compatibility / specialist read or explicit control |
| GET | `/v2/signals` | Supported compatibility / specialist read or explicit control |
| GET | `/v2/stock-quotes` | Supported compatibility / specialist read or explicit control |
| GET | `/v2/asset-quotes` | Supported compatibility / specialist read or explicit control |

MCP legacy tool names remain callable with their prior schemas, including old brand prefixes. New tools/list clients see exactly five tools. Public reads do not invoke models or start collection. The explicit collection and asset-engine POST controls retain their original safeguards. Raw /v2/news and /v2/events remain candidate data; /v3/feed is accepted saved evidence.
