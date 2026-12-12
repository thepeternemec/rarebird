> Historical PostgreSQL implementation. This playbook does not configure the current runtime. See [Vercel snapshots](VERCEL_SNAPSHOTS.md) and do not start its retired workers or migrations.

# Shared persisted asset attention

`GET /api/v2/attention` and MCP `rarebird_attention` now read the same persisted asset-level Jev assessments shown by the stock/crypto workspace and used by ASK RAREBIRD for attention questions. Optional `asset=equity|crypto`, exact `beat_id`, and `limit=1..50` bound the read. Unknown parameters are rejected. This endpoint no longer returns the legacy news-only ranking described below.

The feed returns `policy: combined-asset-attention`, version `1`, status, generation/validity clocks, ranked assessments and worker/evidence coverage. Every assessment retains its stable ID, exact asset identity, heuristic attention score, `what_changed`, `why_now`, `invalidation`, evaluated/expiry clocks, input hash, market observation, accepted original reporting, news coverage, Jev scores and model/request provenance. Missing scores remain null. Market-only and news-only findings remain explicit; an attached report does not prove causality. The score is not a probability, price forecast or trade instruction.

Check feed `valid_until` and each assessment’s `expires_at`; expired records must not be presented as current. `partial`, `empty` and `unavailable` are coverage states, not claims that nothing happened. The workspace hides expired or failed-refresh rows and reads once per minute. Reads never run Jev, retry paid jobs, collect news, notify or trade. Evaluation belongs to the separately authorized bounded worker.

Clicking an attention card opens its exact stock or crypto identity at `#asset-window`, bringing the selected price-and-news window into view and focus. The separate Details control opens the saved Jev assessment; original publisher links remain independent. Loop copies keep the same asset destination and stay outside keyboard and screen-reader navigation.

ASK RAREBIRD routes “what newly deserves attention?” and “why was this asset flagged?” to these stored records before gathering question-specific evidence. Exact-asset current-context questions prefer a current matching assessment; unrelated questions keep the existing evidence fallback, with exact matching assessments retained in structured `attention_assessments`. Ambiguous identities require clarification. MCP research remains prose-first, with supporting evidence on request.

Compatibility: `GET /api/v2/stock-attention` retains the legacy deterministic news-only contract (including optional `window_hours=4..24`); `GET /api/v2/spotlight` / `rarebird_spotlight` retain measured gainers/losers and the original market-spotlight contract. Neither is an alias for the new assessment feed.

## Contextual Emerging extension

Optional `emerging` records now add bounded earlier exact-asset reporting, genuine publisher snippets, six focused Noul/Score/Choice judgments, separate market-response states and publication → collection → assessment latency. News qualification does not require a move; unknown market response never earns Emerging. A later quiet rolling window cannot exclude an earlier reaction. Source baselines and guidance remain unknown when absent. A bounded prospective journal retains nonqualifiers, separate first-assessment/first-qualification outcomes and scoped incumbent comparisons. See [Emerging methodology and coverage](EMERGING_EVENTS.md).

## Combined assessment method (version 1; retained incumbent score)

One bounded Jev request contains each selected asset’s market observation **and** up to six source-linked deduplicated report representatives together. Five Noul judgments assess meaningfulness, current attention-worthiness, news significance, measured support, and contradiction. The worker currently supplies the strongest three stored news clusters per asset. An independently flagged market move is eligible with no matched news; unavailable or incomplete news coverage remains attached.

The published investigation score is an explicitly uncalibrated index, not a joint probability:

```
100 × (0.4 × current_attention + 0.3 × meaningful
       + 0.2 × news_significance + 0.1 × max(market_support, contradiction))
```

Legacy news-only/quiet-market candidates require meaningfulness and current attention both at least 0.5; a qualified contextual development can publish independently of those old combined scores. Independently flagged moves remain visible as watches even with low combined scores. Findings distinguish supported moves, unexplained moves, reporting without a clear response, conflicting evidence, news-only evidence and market watches. These routing thresholds are descriptive research choices, not validated signal cutoffs.

A supported-move label requires meaningful matched reporting, Jev market support at least 0.6, a ready market baseline and a complete measured window **after both publication and first-known time** of every significant attached report. No-clear-response requires that same post-information gate, significant news, low support (below 0.4), absolute and relative returns each at most 0.1%, and absolute residual z below 1. Missing figures or baselines cannot satisfy it. These are conservative temporal/measurement gates, not proof of causality or a forecast of a later reaction.

The assessment expires no later than fifteen minutes after evaluation, the market observation’s original expiry, or any included report’s twenty-four-hour publication boundary. Invalid/future/stale/unsafe evidence is excluded, never replaced by zero. Source timestamps and exact numeric observations stay in structured evidence; primary prose is deterministic, rounded and conditional, driven by the combined Jev judgments rather than another generative writer. Invalidations identify the observation or reporting change that would alter the finding.

The authenticated two-minute worker makes at most one request/eight assets/eighty-eight questions (five incumbent plus up to six contextual questions per asset), shares operator caps with event scoring and records full provider input/output in the existing usage ledger. A public read cannot reserve credits or refresh expiry. See [operations](OPERATIONS.md#combined-attention-worker) for detectors, scope, cost controls and switches. Coverage counts describe the most recent worker run and its source candidates, not a comprehensive market scan or the total retained record count.

## Evidence-first descriptions

Attention prose leads with a source-attributed development when the retained Jev mappings and combined significance assessment support one, or the specific measured volume, liquidity, adjusted-price, volatility or acceleration observation. A small absolute return does not replace the detector's actual qualifying metric. The lead report is selected by identity × relevance × novelty × materiality among qualifying reports (publication time breaks ties), rather than blindly taking the newest headline. `lead_report_id` links this description to its exact retained report; null means the market observation leads, and older clients can omit the field.

The text is composed from saved observations and original headlines, not a free-form Jev rationale. The five Jev judgments, raw evidence, limitations and timestamps remain available in the inspector and through MCP/API. The canonical read applies the same deterministic presentation to older saved assessments without calling a model, writing to storage, changing scores or extending expiry. Source headlines do not establish cause, and missing market data cannot establish a non-response.

## Discovery ordering and continuing watches

The shared feed now orders by `discovery_priority`, separately from the unchanged raw Jev `attention_score`. For legacy records, priority is `attention_score × (0.35 + 0.65 × 2^(-age_minutes/30))`. Contextual records use the new-information/materiality/expectations/source base described in [Emerging methodology](EMERGING_EVENTS.md) with that same age discount; nonqualifying contextual watches use 60% of their incumbent score. Age uses the saved meaningful-change clock, not the latest reassessment time. An ongoing watch retains at least 35% weight; fresh qualified findings can lead without hiding persistent important moves. BTC/ETH receive no automatic slots or ticker-specific penalties. Original scores, evidence, expiry and nulls remain intact across app, MCP and research.

The existing latest assessment JSON stores bounded discovery metadata. That original discovery-only change added no table, cron, provider request or question; the subsequent contextual extension separately adds its bounded journal and typed questions as documented above. A routine timestamp, new assessment ID, repeated copy or removed report does not restart this clock. Reporting is compared by stable persisted event IDs where available and normalized headline hashes (up to 64 identities per tracked asset), with existing Jev novelty/materiality each at least 0.5. This identifies newly attached reporting, not verified historical novelty. Publication time bounds its contribution; late collection does not rejuvenate an old report. Market changes compare against the saved change anchor: unusual-state/detector changes, newly available material measurements, or a numeric delta of at least 25% of its anchor and the field floor (return 0.5 percentage points, relative return 0.3pp, residual z 1, relative volume 1, volatility ratio 0.5, spread 5bps, acceleration 0.2pp). Small changes accumulate against that anchor. These are uncalibrated discovery rules, not forecasts or significance tests. Legacy rows use source timestamps until tracked by the next authorized worker assessment; tracking does not reconstruct historical first detection.

In each normal four-slot movement/news scheduling lane, one strongest candidate is protected (news retrieval strength decays with a two-hour publication half-life) and three slots rotate oldest-assessed assets, alternating stock/crypto when both have waiting candidates. The total remains eight assets per two-minute run (five incumbent plus up to six contextual questions each), with unchanged spend caps, leases and terminal-failure behavior. Broad coverage can still be partial; no qualifying findings are fabricated merely to rotate names. The UI distinguishes recently observed, new reporting, market changed and ongoing watches (30 minutes since meaningful change).

## Legacy news-only attention indicator

`GET /api/v2/stock-attention?asset=equity&limit=10` returns a deterministic investigation ranking built from stored Jev/TypeSafe identity, relevance, novelty and materiality judgments. `asset` is `equity` or `crypto` (default `equity`); the two classes are ranked separately and never mixed. `limit` is 1–50; unknown parameters are rejected. The default rolling publication window is four hours; optional `window_hours` is 4–24. The method below describes the default four-hour v1 ranking. Reads never collect news, call a model, fetch quotes, deliver notifications or execute trades.

This legacy ranking remains available to compatibility clients. The stock and crypto workspace panel now displays the shared asset assessment feed described above. It answers **which covered assets deserve a closer look?**, not which asset to buy or which price will rise. Crypto has especially collision-prone tickers, so a high identity score means the headline names the exact catalog coin, not merely a shared symbol. The 0–100 score is a versioned research heuristic, not a probability, confidence percentage, unusualness percentile, independently verified market indicator or backtested edge.

## Method: `asset-attention-v1`

At a single server `generated_at`, include retained reports whose publication time is within `[generated_at - 4h, generated_at]`, inclusive. A recent first-seen, scoring time or event update cannot refresh old news. Exclude missing/invalid/future publication times. This window runs outside market hours too.

Restrict mappings to exact catalog `beat_id`s of the requested asset class. A crypto mapping never competes with an equity mapping, so a ticker shared by a coin and a company cannot blend the two. Require a scored mapping, finite values in [0,1] for all four factors, nonempty model/request hash, valid scoring time no later than the calculation, and the class floor below.

| Class | Identity | Relevance | Why |
| --- | --- | --- | --- |
| Equity | ≥0.85 | ≥0.70 | The app-wide display policy for accepted mappings. |
| Crypto | ≥0.75 | ≥0.70 | Crypto headlines are often market roundups naming several assets, so the model's identity judgment runs lower. **This lower floor is an uncalibrated research heuristic**, not evidence that crypto identity is reliable. |

The response returns the applied floors as `gates`, so a client never has to assume them. Crypto tickers also collide with ordinary words and with equity tickers; a high identity score means the headline names the exact catalog coin, not merely a shared symbol. Rejected, pending, failed and legacy incomplete mappings do not contribute. Missing values are not zero. Valid zero-strength evidence is counted as complete but cannot create a ranked investigation candidate.

For each report-to-stock mapping, use the four factors from that same judgment:

```
product = identity × relevance × novelty × materiality
recency_weight = 2 ^ (-age_hours / 2)
contribution = product × recency_weight
```

A newly published report with factors .95, .90, .85, .80 contributes .5814. The same report contributes half as much after two hours and one quarter at the four-hour boundary, then leaves the window.

### Repeated coverage

For each stock, order reports by descending contribution, then report ID. Form evidence clusters greedily using complete-link: a new member must match **every** current member by exact URL, normalized title, or a stored same-event or duplicate score ≥0.90. A≈B and B≈C do not establish A≈C. Retain every original and judgment; only the strongest report represents the cluster. Cluster strength does not sum copies. These clusters are candidate developments, **not verified independent events**. Unknown comparisons remain unknown; incomplete comparison coverage can still split repeated developments. Repeated sources and publisher counts do not verify a claim.

Use at most the three strongest positive cluster contributions, `a ≥ b ≥ c`, with missing positions zero:

```
score = 100 × [a + (1-a) × (0.25b + (1-0.25b) × 0.125c)]
```

The strongest development leads. The second can fill at most 25% of the remaining headroom; the third at most 12.5% of what remains after the second. Extra clusters do not add points, so sheer headline count cannot accumulate an unbounded score. This formula deliberately limits corroboration/fragmentation boosts; it is **not** a noisy-OR probability calculation or a claim that factors or clusters are independent. Thresholds and weights are explicit v1 heuristics awaiting evaluation. No arbitrary “buy” or “investigate above X” threshold is implied by rank.

Rank by the unrounded score, then `beat_id` for deterministic ties. Round only for display. Each row supplies the top three evidence representatives and their factors, raw product, recency weight, contribution, cluster size, original title/link/source/publication time, model, request hash and scoring time. Source/report/cluster counts cover all eligible stored evidence for that stock; only up to three clusters contribute.

## Coverage, gaps and expiry

The reader queries retained report/job tables directly in one repeatable-read transaction, not the first events page. New reports attached to old events and reports waiting for materialization remain eligible. An index supports publication-window reads.

`coverage` distinguishes:

- catalog assets in the requested class (the potential universe, not a claim of checked coverage);
- raw retained stock feed rows in the window, which can repeat across topics;
- feed rows beyond the historical catch-up cursor (`feed_rows_ahead_of_cursor`); some may already have been imported through the fresh-headline lane, so this is not an unprocessed-row count;
- mapping candidates within the scanned window and their complete/pending/failed/incomplete counts;
- identity/relevance exclusions and eligible mappings;
- ranked/returned stock counts and latest candidate publication;
- pending/running and failed pair comparisons scoped to the selected in-window reports (known unresolved comparisons make coverage partial);
- worker last success, status and five-minute health check;
- storage truncation (20,000 mapping rows or 100,000 pair-job rows) and a separate `grouping_truncated` CPU safety flag.

Clustering precomputes normalized titles and indexes URL/title/pair-neighbor candidates rather than comparing every pair of unrelated reports. Complete-link checks have a deterministic 200,000-comparison CPU budget. If exhausted, grouping stops and coverage becomes partial: unprocessed reports/stocks add no score or speculative boosts, cluster/rank counts are lower bounds, and only actually clustered repeats count as suppressed. This is separate from database statement timeouts.

Feed rows and mappings are different units; do not divide them to invent a completion percentage. Rows under the source cursor can still lack mappings because of ingestion validation, bounded processing or retention. A checked topic is not guaranteed to have current scored reporting. Historical ingestion pauses while the existing queue drains. A separate bounded priority lane samples up to 12 unsampled current-window stock feed rows, at most one per topic, without advancing the catch-up cursor. A source-ID ledger prevents the latest-arrival watermark from skipping other retained four-hour candidates. It prefers finance-specific headline vocabulary as a retrieval heuristic (never a score), rotates among least-recently sampled topics within that tier, then prefers newer publications. Generic headlines remain eligible through fallback and ordinary catch-up. The existing identity/relevance model gates are not relaxed to fill the ranking.

Priority ingestion pauses while at least 192 recent mapping/pair jobs are pending; a single sample can add at most 72 jobs before the next queue check. Unsampled originals remain eligible for priority sampling while in the four-hour window and ordinary catch-up while in its retained ingestion window. The source-ID ledger records sampling, not accepted identity or successful scoring; failed jobs remain terminal. This is bounded, financially biased fresh-evidence sampling, not full four-hour or market-wide coverage.

The same paid request now selects up to 12 recent jobs (mappings first, then comparisons) and fills the rest from the oldest queue, deduplicating job IDs. With a full 24-job batch, the old queue retains at least 12 slots. The one-request/minute, at-most-96-question, spend, lease and terminal-failure safeguards are unchanged. The indicator's GET never starts this work; the existing authorized cron does.

`ready` means the retained candidate window has no known pending/failed/incomplete/catch-up/truncated or worker-health gap. It does **not** mean the entire market was observed. `partial` can contain useful rankings, explicitly scoped to the available evidence. `empty` means no positive fully scored qualifying evidence in retained coverage, not that nothing happened. `unavailable` means storage could not be read (HTTP 503); zero coverage in that envelope is unknown rather than a quiet market.

`valid_until` is sixty seconds after calculation. Clients must refresh/recalculate as time rolls, and must not show an expired or failed-refresh ranking as current. The workspace refreshes once per minute. Scores are computed on read from persistent judgments; no score history, performance outcomes, calibrated thresholds or alerts are claimed in v1.

## Novelty caveat

Current Jev mapping inputs provide headline, asset identity and optional attributed market observation, not an exhaustive strictly pre-publication news baseline or consensus/price expectations. **Novelty is a title-semantic judgment, not verified historical novelty, and never proof that news is not priced in.** Materiality is likewise a model judgment, not measured price impact. Adding a saved pre-report coverage baseline and prospective outcome evaluation are follow-up research requirements, not capabilities of this version.

## Example

```sh
curl 'https://www.rarebird.network/api/v2/stock-attention?asset=equity&limit=10'
curl 'https://www.rarebird.network/api/v2/stock-attention?asset=crypto&limit=10'
```

Read `status`, `window`, `valid_until` and `coverage` before interpreting `ranking`. Link original evidence and preserve its provenance. Open the exact asset workspace by `beat_id` for further reporting and separate price observations; do not infer price direction or causation from the attention score.
