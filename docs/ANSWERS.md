> Historical PostgreSQL implementation. This playbook does not configure the current runtime. See [Vercel snapshots](VERCEL_SNAPSHOTS.md) and do not start its retired workers or migrations.

# Plain-language answers

Ask a stock or crypto question on the homepage or above the market workspace. `POST /api/v2/research` and MCP `rarebird_research` use the same flow. The main answer is a short explanation of what matters, why it may matter and material uncertainty. Numerical scores, source lists, processing steps and detailed methodology are not the default presentation.

Select **Show evidence**, ask “show sources”, or include a request for evidence in the question to inspect sources, dates, reasoning, coverage and next checks. Opening already-returned evidence makes no additional model call. MCP returns answer prose in its text content; its structured result retains evidence for programmatic use. The host should show that evidence only when the user asks.

## What the writer receives

The existing asset resolver identifies up to three exact catalog assets and asks for clarification on ambiguous tickers. Explicitly naming another asset overrides the selected window. Retrieval combines bounded recent reporting, accepted TypeSafe mappings (including nullable favorable/adverse judgments), available issuer records and identified market observations. Exact copies and saved high-probability duplicate relationships are consolidated. Known rejected mappings do not enter the explanation as unscored reporting.

Stock reference prices use the existing Alpaca adapter, retaining IEX/SIP source scope; crypto uses exact name-and-symbol matches in the existing CoinGecko provider page, with the established identified-quote fallback for Bitcoin/Ethereum/Solana. Broader catalog news coverage does not imply complete price coverage. Deeper measured anomaly checks remain the existing six-asset pilot. Current answers exclude stale/future evidence and never substitute another asset's quote. The evidence panel retains stale records with their real timestamps.

## How the answer is written

The answer is **composed from TypeSafe (Jev) judgments, not written by another model.** Jev's question types are Choice, Score, Noul and Box: it classifies and scores, it does not emit prose. So Rarebird assembles the explanation from judgments the pipeline already paid for — identity, relevance, novelty and materiality — plus the attributed headline itself.

The consequences matter: there is one metered provider instead of two, no second credit balance, no per-answer token spend, and every sentence traces to a stored judgment rather than a paragraph nobody can audit. Answer composition makes no provider request. Retrieval can still read the existing market-data adapters.

Selection and wording:

- Only fresh evidence with a stored judgment is considered, and only when identity and relevance clear the same floors the event flow uses.
- Headlines are ranked by identity × relevance × novelty × materiality, so the strongest judged report leads rather than the newest. Missing factors do not default to full strength. Each requested asset receives its own report in a comparison; missing coverage stays explicit. Reports are not described as sharing a theme merely because they mention the same asset.
- Answers explain the reported development and its possible meaning in ordinary language. Risk, driver, timing and comparison questions receive different limits; internal match and scoring terminology stays out of the main response. Saved favorable/adverse judgments remain conditional, not price forecasts.
- Evidence whose text carries a URL or markup is never quoted, because the answer must not smuggle in links or HTML.
- No figure is introduced by Rarebird. The only numbers that can appear are those already inside the quoted headline, and the grounding validator checks them against the cited evidence.
- When nothing fresh, citable and judged is available, the response stays `evidence_only` with `generation_error` set to `insufficient_evidence`. An unfounded paragraph is worse than an honest gap.

Jev supplies semantic judgments; Rarebird explains the collected information. This does not re-enable the retired forecasts, scheduled generative intelligence or legacy investment generation. GETs, page loads, scored-feed/spotlight reads and evidence expansion never compose an answer. Straightforward current-price questions use measured quote text without composition.

The writer must answer in everyday language and preserve the difference between attributed reporting, observed prices and conditional interpretation. A matching headline and move cannot establish causality. Runtime checks enforce output structure, known fresh citation IDs, unchanged observation claims and numeric grounding. These checks do not prove every interpretation true. Missing evidence, provider failure or rejected output produces an honest unavailable explanation with the retained evidence still inspectable; it must never be presented as a completed analysis.

The [answer contract](../packages/contracts/src/research.ts) and grounding validator define the response structure. Jev judgments remain semantic evidence, not verified market facts or forecasts.

## Current-price questions

Stock/share-price and “trading at” requests use exact-asset market adapters before
news or attention reads. Missing or older-than-ten-minute quotes return an explicit
price-unavailable answer; they never fall through to a news summary. US-share
requests cannot substitute a tokenized-equity venue price. Price responses retain
source, original observation time and partial coverage for multi-asset requests.
