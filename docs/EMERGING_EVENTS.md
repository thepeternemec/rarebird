> Historical PostgreSQL implementation. This playbook does not configure the current runtime. See [Vercel snapshots](VERCEL_SNAPSHOTS.md) and do not start its retired workers or migrations.

# Contextual Emerging events

Emerging is an optional structured extension of the existing saved asset attention record, not a new prediction endpoint. Stock and crypto cards, Inspect, ASK and MCP `rarebird_attention` read the same `emerging` object. Public reads never collect, run inference, renew expiry, notify or trade.

## Evidence before novelty

The authorized worker supplies an exact asset, a current attributed report, its literal retained publisher excerpt when available, up to six earlier exact-asset reports (prioritizing up to four same-event reports), actual supplied expectation baselines and supplied milestones. Earlier reports must have been both published and collected strictly before the lead publication. Future or later-collected evidence cannot fill this baseline. Original titles, URLs, collection/publication times and Jev request provenance remain attached.

Context is selected before the strongest-three presentation truncation. Event memory is a bounded prospective journal, not a complete news archive. Missing, truncated or unavailable earlier context is not evidence of novelty. Existing headline-level novelty scores remain legacy semantic judgments; they do not substitute for the contextual comparison.

Six focused question types are combined in code:

| Judgment | Primitive | Missing-data behavior |
| --- | --- | --- |
| Substantive fact absent in supplied earlier reports | Noul | Null without usable earlier comparison; copies/recaps are not updates |
| Changes actual supplied expectations | Noul | Null without a documented earlier baseline; never inferred consensus |
| Exact-asset economic/operational materiality | Score | Ordered 0 routine, 1 minor, 2 meaningful, 3 major, 4 transformational |
| Supported mechanism | Choice | Revenue, costs, financing, regulation, token supply/demand, security, unknown |
| Central factual claim supported by the literal excerpt | Noul | Null without genuine prose; headline copies are not proof |
| Observable checkpoint | Choice | Only supplied milestone IDs or none; no invented dates or catalysts |

A five-level TypeSafe Score returns a fractional **0–4 criterion index**, not a probability. Wire validation keeps exact requested types, options and legends and finite in-range values. Independently rounded probabilities and Scores are accepted only when a coherent unit-mass distribution and reported weighted mean are jointly feasible within two-decimal rounding intervals. Original vendor values remain unchanged; inconsistent distributions and Scores still fail closed. Mechanism selection is a supported channel to investigate, not a causal finding. The official [Score](https://docs.typesafe.ai/primitives/score.md), [Choice](https://docs.typesafe.ai/primitives/choice.md) and [wire schema](https://docs.typesafe.ai/api/system-one.md) describe the typed transport.

A news development qualifies when contextual new information and excerpt support are each at least 0.7, materiality at least 2/4, and the accepted lead passes the shared useful-evidence gates (identity >= 0.90, relevance >= 0.65, materiality >= 0.40, with explicit entity context for cross-market ticker collisions). Expectations remain unknown if absent and are not a mandatory gate. These are uncalibrated research thresholds, not calibrated event truth or return probabilities. Qualification does not require a price move or even available prices; it can publish independently of the old combined movement scores.

## Separate market response

Qualified news with missing measurements is **New development / Response unknown**, not early. The structured states are:

- `no_significant_response_observed`: a fresh ready-baseline post-publication/collection window has absolute and relative returns each at most 0.1% and absolute residual z below 1.
- `reaction_underway`: an aligned ready-baseline window has absolute and relative returns exceeding 0.1% and absolute residual z at least 2. This is association, not cause.
- `unknown`: missing, stale, incomplete, pre-information, insufficient-baseline, marginal or temporally unsuitable measurements.

For either measured response state, the entire window must start after publication and collection and its observation must be no more than five minutes old. The quiet state additionally requires a start **within 60 seconds of publication**. This declared one-minute bar tolerance is conservative: a later quiet rolling window cannot exclude an earlier reaction. A later sufficiently unusual measured window can still establish Reaction underway, without retroactively implying quiet earlier prices. Intra-window paths and the first partial minute are not verified by a window return. Broad hourly crypto observations ordinarily lack a ready event-aligned baseline and therefore remain unknown. Tokenized equity quotes never stand in for listed shares.

Only qualifying news with the measured quiet state receives `status: emerging`. Otherwise qualifying news is `developing`; weak or missing evidence is `insufficient_evidence`. A quiet measured window does **not** establish unpriced information or predict a later move. Sparse Emerging labels are expected when collection or market coverage is late.

## Discovery order and lifecycle

The original `attention_score` and original Jev answers remain unchanged for provenance and incumbent comparisons. For contextual records, the discovery base priority is:

```
40 × new_information + 35 × materiality/4
+ 15 × changed_expectations (zero contribution if unknown)
+ 10 × source_quality (primary 1, secondary 0.5, unknown 0)
```

This is a heuristic index, not a joint probability. Nonqualifying contextual watches use 60% of their legacy attention score. The existing 30-minute half-life / 35% continuing-watch floor then discounts the meaningful-change age. Legacy records without contextual fields keep their existing discovery calculation.

Stable persisted event IDs are reused where available. An event already seen does not block a genuinely substantive supported update; another title or routine reassessment does not renew prominence. Typed nonqualifiers cannot use a legacy headline novelty score to manufacture an update. Price changes can change the response state but do not renew unchanged qualifying news. Fallback title identities and the upstream four-member/24-hour pairing bounds can leave uncertain fragments separate; this is not comprehensive semantic event resolution.

## Literal snippets and primary-source priority

The existing ingestion run now visits four explicit official owner feeds **before** the secondary crypto feeds and broad Google scan:

- Bitcoin Core: <https://bitcoincore.org/en/rss.xml>
- Ethereum Foundation: <https://blog.ethereum.org/en/feed.xml>
- Apple Newsroom: <https://www.apple.com/newsroom/rss-feed.rss>
- NVIDIA Investor Relations: <https://investor.nvidia.com/rss/pressrelease.aspx>

Registry v1 URLs were publicly verified on 2026-12-03. Primary attribution requires the registered ingestion namespace, exact catalog owner and exact HTTPS article hostname—not a familiar publisher name. The lane is at most four feeds, two concurrent requests, twelve fresh items per feed, a 20-second total deadline and a 1 MiB response cap. Redirects, off-host article links, XML entity declarations, invalid/future dates and unsafe URLs are rejected. It stays within the existing ingestion deadline and introduces no new cron or paid provider.

Actual RSS descriptions/Atom summaries or inline content provide at most 320 plaintext characters. No article fetching, paywall bypass, generated excerpt or full-text archive is added. Google RSS normally supplies no prose; NVIDIA's verified feed descriptions were empty. Those missing excerpts stay unknown. Secondary snippets are attributed publisher statements, not independent verification. Existing URL-level ingestion deduplication remains: edits to an already stored article at the same URL are not a content-version feed. Substantive updates arriving as distinct reports can update an event; comprehensive in-place article revision detection is not claimed.

Default catalog collection remains every ten minutes. This does not start temporary one-minute sessions or guarantee sub-minute detection. Four primary feeds are a bounded pilot, not catalog-wide primary-disclosure coverage. Guidance extraction, consensus vintages and a reliable milestone inventory are **not collected today**; the typed fields support supplied evidence but must remain null/none in its absence.

## Bounded prospective evaluation

The additive database migration creates a 7-day, at-most-10,000-event journal, separate from immutable originals and paid ledgers. The worker writes at most eight evaluated entries/run, **including nonqualifiers**, and maintains at most 32 due event rows/run. Routine reassessments are not new independent samples. Only a grounded source-content update increments an event revision. JSON records are at most 16 KiB; overflow explicitly omits context with its hash and exact paid request reference, never a silently truncated quote.

Publication → collection, collection → assessment and publication → assessment latencies remain separate, with missing clocks null. Initial all-event decisions, references and outcomes are frozen. An event that later qualifies gets a separate first-qualification snapshot and fresh reference; its initial rejected outcome is not relabeled as a successful or failed alert. Current state and ever-qualified status remain distinct.

Closed actual-share bars versus SPY, or verified same-venue crypto peer profiles, can supply frozen reference measurements and later 15/60/240-minute benchmark-adjusted observations. Missing coverage remains missing and is never reconstructed from a later quote or inverted rolling return. These are reference returns before costs, not executed trades, event causality or proof of useful discovery.

The incumbent raw-score rank and new qualifier priority are saved for the **same evaluated batch**, not an unobserved full-market counterfactual. First top-three entry times can give a paired operational lead-time proxy; one-sided observations stay censored. False-alert review starts explicitly unreviewed. No reviewed labels means no false-alert rate—not a zero rate. Feed evaluation keeps initial all-event and first-qualification outcome counts separate. This begins prospectively at deployment; there is no fabricated historical first detection, performance claim or guaranteed edge. The authorized worker computes one global evaluation rollup per successful run and saves it with the existing state row. Public reads reuse that snapshot without journal aggregation queries. `evaluation.scope: all_assets` and its original `as_of` timestamp remain explicit even on a filtered workspace or exact-asset query; those counts are not relabeled as filtered statistics.

## Spending and failure boundaries

One existing authorized attention run still evaluates at most eight assets and makes at most one provider request. Five legacy Noul questions plus up to six contextual questions give **at most 88**, below the transport's 100-question cap. Missing comparison/support questions are omitted rather than assigned false confidence. Actual question counts reserve the shared daily operator budget, attention keeps its existing lease and one-request/two-minute scheduled cadence, input remains at most 128,000 UTF-8 bytes, and shared provider concurrency remains two. The event worker's existing rolling one-minute spacing remains separate: reusing its watermark for attention would permit the every-minute event lane to starve odd-minute attention runs. No global scheduler policy is changed. Oversized batches are packed smaller before reservation, without labeling omitted candidates negative. Failed fingerprints are not automatically retried as paid work.

The additive migration is in [the Emerging schema](../db/emerging-attention.sql); existing databases must apply it before enabling the updated worker. Missing storage fails closed, not via DDL on a public GET. The UI retains source links, exact identities, original model/request provenance and explicit expiry.


## Independent news discovery

The attention response also includes `news_discoveries`: at most ten distinct equities and ten distinct crypto assets from the worker’s existing bounded latest-day mappings. Selection requires original identity >= 0.90, relevance >= 0.65, materiality >= 0.40, novelty >= 0.50, valid publication/collection/scoring clocks and original model/request provenance. Routine price predictions, targets and generic technical-analysis headlines are withheld from this discovery lane. Saved scores are never rewritten. Cross-market ticker collisions require explicit entity context even when semantic identity is high.

This lane does not require a price move or a second asset-level inference call. It shows attributed reporting, not a contextual Emerging qualification or proof that news is unpriced. Priority is the existing product of the four original judgments with adaptive publication-age decay; it is a heuristic, not a probability. One strongest deduplicated report per asset is retained for discovery diversity. Coverage is bounded by the existing source sample and strongest-three clusters, not an exhaustive news scan.

The snapshot is saved in the existing worker-state JSON and served in the existing attention read; no extra per-visitor SQL query, source fetch, model call, endpoint or polling timer is introduced. Publication age sets a 24-hour expiry. It is refreshed independently of the eight-asset paid assessment batch, including when that batch is budget-blocked or fails after source selection. A disabled worker does not refresh it. The app presents news discoveries and market assessments together in one Market attention frame and card row in both workspaces. Cards retain their evidence type and original scores; one pause control governs the row, and evidence opens within the same frame. Exact reports already leading an assessment are shown once. Qualified developments remain visible even before a price move. MCP receives both in its existing attention capability.

The broad crypto movement screen now requires an own one-hour move of at least 1%, or at least 0.5% together with 0.75 percentage points of Bitcoin-relative divergence. A flat/tiny own move cannot qualify solely because Bitcoin moved. Recognized cash-pegged provider identities, including Cap USD, use own returns only. This is a conservative movement heuristic, not a calibrated historical anomaly detector. Provider 24-hour return is preserved separately as context when available. Existing invalid assessments are withheld until the worker reassesses them; original stored snapshots and diagnostic judgments are not rewritten.
