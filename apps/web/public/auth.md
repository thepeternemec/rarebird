# Rarebird public access

Public MCP and anonymous REST reads require no registration, account or API key. Connect to `https://www.rarebird.network/api/mcp` using Streamable HTTP and no authentication. REST base: `https://www.rarebird.network/api`.

## Five public tools

| Tool | REST operation | Purpose |
| --- | --- | --- |
| `rarebird_search` | `GET /v3/search` | Find exact catalog identities |
| `rarebird_attention` | `GET /v3/attention` | Discover what deserves attention |
| `rarebird_asset` | `GET /v3/asset` | Price, useful news and attention together |
| `rarebird_feed` | `GET /v3/feed` | Accepted scored evidence and cursor follow-ups |
| `rarebird_research` | `POST /v3/research` | Plain-language answer to an actual question |

```http
GET /v3/asset?asset=AAPL HTTP/1.1
Host: www.rarebird.network
```

The API root lists these five operations; `GET /v2/tools` provides their function schemas. Reconnect MCP clients to refresh a cached discovery list. Older tool names and /v2 data routes remain callable for compatibility and diagnostics, outside the five-tool list.

## Limits and optional keys

Anonymous callers get 120 requests/minute. Existing optional account keys raise the ceiling to 1,200. Responses carry X-RateLimit-Limit, X-RateLimit-Remaining, X-RateLimit-Reset and X-RateLimit-Tier. On 429, follow Retry-After rather than retrying immediately.

A keyed agent trial lasts seven days from its first metered REST use, with up to $6 usage credit. Existing empty feed checks cost $0.0005; checks returning evidence cost $0.004. The consolidated /v3/feed keeps that policy; a response asking to clarify identity is unmetered. Existing legacy prices remain unchanged. MCP tool calls are not billed. Public anonymous reads remain free.

Key trial expiry returns 402 trial_expired; exhausted credits return 402 payment_required. Read `GET /keys/trial` with the bearer key for its deadline/credit. Key rotation cannot restart the account's trial. Optional human account/key setup is at https://www.rarebird.network/keys. Never put a private key in a URL or publish it in agent output.

## Evidence behavior

Asset and feed selectors accept company name, ticker or exact beat_id. Ambiguous names return candidates; choose the exact stock/crypto identity. Feed requires saved identity >=0.90, relevance >=0.65 and materiality >=0.40. Required missing scores and known duplicates are withheld. Sources, original scores, model provenance and times remain attached. Coverage can be partial; an empty page is not proof of no news. Feed cursor and history cursor are different operation-bound bookmarks; keep them separate. Public reads do not invoke a model or start collection, monitoring, notifications or trades.

https://www.rarebird.network/docs/connect
