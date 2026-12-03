# Plain-language answers

Ask a stock or crypto question on the homepage or above the market workspace. `POST /api/v2/research` and MCP `rarebird_research` use the same flow. The main answer is a short explanation of what matters, why it may matter and material uncertainty. Numerical scores, source lists, processing steps and detailed methodology are not the default presentation.

Select **Show evidence**, ask “show sources”, or include a request for evidence in the question to inspect sources, dates, reasoning, coverage and next checks. Opening already-returned evidence makes no additional model call. MCP returns answer prose in its text content; its structured result retains evidence for programmatic use. The host should show that evidence only when the user asks.

## What the writer receives

The existing asset resolver identifies up to three exact catalog assets and asks for clarification on ambiguous tickers. Explicitly naming another asset overrides the selected window. Retrieval combines bounded recent reporting, accepted TypeSafe mappings (including nullable favorable/adverse judgments), available issuer records and identified market observations. Exact copies and saved high-probability duplicate relationships are consolidated. Known rejected mappings do not enter the explanation as unscored reporting.

Stock reference prices use the existing Alpaca adapter, retaining IEX/SIP source scope; crypto uses exact name-and-symbol matches in the existing CoinGecko provider page, with the established identified-quote fallback for Bitcoin/Ethereum/Solana. Broader catalog news coverage does not imply complete price coverage. Deeper measured anomaly checks remain the existing six-asset pilot. Current answers exclude stale/future evidence and never substitute another asset's quote. The evidence panel retains stale records with their real timestamps.

## On-demand generation

A single structured-output writing call runs only for an explicitly submitted research question or interactive agent question. The call has a 20-second deadline, no automatic retry and at most four concurrent answers per server instance. Existing public request rate limits remain in force.

The writer picks its transport in this order:

1. **`OPENAI_API_KEY`** — any OpenAI-compatible endpoint, set `OPENAI_BASE_URL` to point elsewhere (OpenRouter, Groq, Together, a self-hosted gateway). Model: `RAREBIRD_ANSWER_MODEL`, default `gpt-4o-mini`. The response is constrained with a strict JSON Schema, so an incompatible model fails cleanly rather than returning prose.
2. **`AI_GATEWAY_API_KEY`**, then the request's Vercel OIDC token — the Vercel AI Gateway, default model `openai/gpt-5.4-mini`, overridable with `RAREBIRD_ANSWER_MODEL`, also verifiable against the Gateway catalog.

An operator's own provider key takes precedence because Gateway credit is a separate wallet that can be empty; a deployment with neither reports `not_configured` and still returns the evidence.

Provider failures are reported as a class, never as raw detail: `not_configured`, `answer_no_credit` (HTTP 402 from the Gateway), `answer_rate_limited`, `answer_timeout`, `answer_model_unavailable` (401/400/404, e.g. a wrong model id), `answer_invalid_output` (rejected structure or grounding) and `answer_unavailable`. The class and HTTP status are appended to `generation_error` so an operator can tell an unfunded wallet from a bad model id without server log access.

Jev supplies semantic judgments; the writer explains the collected information. This does not re-enable the retired forecasts, scheduled generative intelligence or legacy investment generation. GETs, page loads, scored-feed/spotlight reads and evidence expansion do not run the writer. Straightforward current-price questions use measured quote text without generation.

The writer must answer in everyday language and preserve the difference between attributed reporting, observed prices and conditional interpretation. A matching headline and move cannot establish causality. Runtime checks enforce output structure, known fresh citation IDs, unchanged observation claims and numeric grounding. These checks do not prove every interpretation true. Missing evidence, provider failure or rejected output produces an honest unavailable explanation with the retained evidence still inspectable; it must never be presented as a completed analysis.

The implementation follows [AI SDK structured output](https://ai-sdk.dev/docs/ai-sdk-core/generating-structured-data) and [Gateway authentication](https://vercel.com/docs/ai-gateway/authentication-and-byok).
