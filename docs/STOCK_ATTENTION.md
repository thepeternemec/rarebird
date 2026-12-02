# Four-hour market attention indicator

`GET /api/v2/attention?asset=equity&limit=10` returns a deterministic investigation ranking built from stored Jev/TypeSafe identity, relevance, novelty and materiality judgments. `asset` is `equity` or `crypto` (default `equity`); the two classes are ranked separately and never mixed. `limit` is 1–50; unknown parameters are rejected. `GET /api/v2/stock-attention` remains a compatibility alias for the same handler. The rolling publication window is fixed at four hours. Reads never collect news, call a model, fetch quotes, deliver notifications or execute trades.

Both the stock and crypto workspaces display the ranking above the selected asset; the panel follows the workspace you are in. It answers **which covered assets deserve a closer look?**, not which asset to buy or which price will rise. Crypto has especially collision-prone tickers, so a high identity score means the headline names the exact catalog coin, not merely a shared symbol. The 0–100 score is a versioned research heuristic, not a probability, confidence percentage, unusualness percentile, independently verified market indicator or backtested edge.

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
curl 'https://www.rarebird.network/api/v2/attention?asset=equity&limit=10'
curl 'https://www.rarebird.network/api/v2/attention?asset=crypto&limit=10'
```

Read `status`, `window`, `valid_until` and `coverage` before interpreting `ranking`. Link original evidence and preserve its provenance. Open the exact asset workspace by `beat_id` for further reporting and separate price observations; do not infer price direction or causation from the attention score.
