> Historical PostgreSQL implementation. This playbook does not configure the current runtime. See [Vercel snapshots](VERCEL_SNAPSHOTS.md) and do not start its retired workers or migrations.

# Asset windows and persisted event evidence

The app opens stock and crypto trader windows. Search a company or coin to see its quote, reporting, TypeSafe identity/relevance and pair judgments, source timestamps, and model metadata together. Events and Engine are no longer app tabs. Existing `/app?topic=`, `/app/engine?beat=` and `/app/forecasts?beat=` bookmarks retain their asset selection in the appropriate market window. The event API remains available for agents and supplies stored evidence to the asset view.

Read [the trader workspace guide](TRADER_WORKSPACE.md) for the UI and filtering contract.


The event API supplies persisted candidates and per-report semantic judgments to asset windows and agents. Visiting a stock or crypto window does not request a paid evaluation. Manual evaluation remains an explicit REST operation.

## Eight different questions

| Probability | What TypeSafe judges | What it does not establish |
| --- | --- | --- |
| Asset identity | Does this report actually refer to this exact catalog entity? | A guessed ticker assignment or verified fact |
| Market relevance | Does it contain information relevant to the entity's business, network or market context? | Materiality, causation, direction or a profitable trade |
| Novelty | Is this new information, not already reflected in recent coverage or an established trend? | That a development is not already priced in, or a measure of surprise |
| Materiality | Is this the kind of development that would meaningfully change a trader's near-term assessment? | Direction, magnitude or a future price move |
| Favorable development | Does the report describe a concrete favorable development for this exact asset? | A forecast of rising prices or proof of causality |
| Adverse development | Does the report describe a concrete adverse development for this exact asset? | A forecast of falling prices or proof of causality |
| Same event | Do these two reports describe the same specific occurrence? | That every report about the same company belongs together |
| Duplicate report | Do these titles substantially repeat the same reported information? | Full-text identity, plagiarism or independent verification |

Novelty, materiality and favorable/adverse development are asset-level mapping judgments, so they appear only on title-to-topic mappings; report pairs keep the same-event and duplicate questions. The read-only [four-hour market attention indicator](STOCK_ATTENTION.md) composes all four mapping factors into an evidence-backed investigation ranking for equities and crypto separately, at `GET /api/v2/attention?asset=equity|crypto`.

Probabilities are model judgments, not calibrated accuracy guarantees. Missing scores are `null`, never zero or a synthetic percentage. Multiple topic mappings can be attached to the same report; a shared ticker does not resolve identity. The app derives accepted/review/excluded labels from the existing asset policy: accept at identity ≥0.85 and relevance ≥0.70; review when both are ≥0.50; otherwise exclude. Unscored or failed mappings remain unscored. These display decisions do not rewrite source-feed membership. Topic filters include retrieval candidates so rejected and uncertain mappings remain inspectable; a topic tag is not proof that all reports were accepted.

An event's displayed title is an original headline. Its reports keep their publisher, original URL, publication time and first-seen time. Model provenance and scoring time accompany saved judgments. A quoted market observation is sourced context, not proof of a headline's claim or its effect on prices.

## Grouping and event continuity

Grouping uses persisted same-event judgments with conservative acceptance checks, rather than converting lexical similarity into a probability. Reports remain separate when evidence is absent or uncertain. A single report is an event candidate, not a confirmed real-world event. Duplicate judgments label relationships; no source report is deleted.

The initial implementation intentionally bounds candidate retrieval, comparisons and group size. A group can contain at most four reports, and bounded candidate generation can leave separate groups that describe the same occurrence. This is incomplete grouping, not proof that the groups are independent. A new report must score at least 0.90 against every existing member before it can join: A≈B and B≈C alone do not establish A≈C. Stored memberships and originals are retained. Read snapshots reconcile already-created groups when late same-event judgments meet the same complete-link rule, or originals are exact publisher repeats within a bounded time window. The oldest returned group supplies the display ID; originals and scoring provenance stay inspectable. This reconciliation is scoped to the returned page, so uncompared reports and groups on different pages can remain separate. The asset window also reconciles the loaded reports before displaying them.

The worker drains queued judgments before importing more historical latest-day source rows (up to 2000 per run). A separate fresh-headline lane samples up to 12 unsampled stock reports within four publication hours, one per topic, even during catch-up. A source-ID ledger preserves unsampled candidates instead of skipping them with a latest-only watermark. Sampling prefers financial headline vocabulary (retrieval only), rotates least-recently sampled topics within that tier, and then favors newer publications; these heuristics never replace model probabilities or relax acceptance gates. It never advances the historical source cursor and pauses at 192 recent pending jobs (mapping and pair), with at most 72 more jobs possible from one sample. Both ingestion lanes share the eight-second budget. Scoring reserves up to 12 recent jobs, mappings first, then fills the 24-job batch from the oldest pending queue. Old work is not deleted or automatically retried; full source coverage is not promised. It considers at most 12 recent same-topic candidates and selects up to three report pairs for a new report. Up to three exact-source topic hints receive separate mapping judgments. Reports waiting for their initial comparisons may not yet appear as groups; global queued report/job counts expose that backlog. Candidate selection is a retrieval heuristic, never a probability.

## Read-only API

```sh
curl 'https://www.rarebird.network/api/v2/events?limit=20'
curl 'https://www.rarebird.network/api/v2/events?beat_id=b_bb964843350e&limit=20'
```

`GET /api/v2/events` never calls TypeSafe, fetches new market observations or starts a collector. It returns:

- `events`: grouped source reports, topic mappings and pair judgments;
- `coverage`: counts for the returned window and explicit bounded-candidate scope;
- `processing`: operator configuration, recent worker state and budget reservations;
- `pagination`: `has_more` and `next_before`; pass the latter as `before` for the next page;
- `limitations`: evidence, grouping and probability boundaries.

Read status before interpreting an empty result. Missing configuration or storage is not evidence of no market events. Older stored judgments can remain available when background processing is disabled or failing. Refresh the first page for newly recorded events; pagination is not a subscription or an immutable historical snapshot.

## Complete TypeSafe calls

`GET /api/v2/typesafe-data?limit=10` returns every retained call in paginated form. Optional `beat_id` selects candidate asset scope, including rejected mappings and pair-only calls; no source-publication cutoff or event-membership requirement applies. `records` contain saved judgments and provenance, input/output token counts, statuses, requested and returned models, and full JSON input/validated output when captured. Follow `pagination.next_before` as `before`.

New real calls persist exact public-news application input before HTTP and validated output on success, in the same transactions as usage accounting. Credentials, headers and provider error bodies are excluded. Historical event calls expose retained per-job evidence and probabilities with missing original payloads marked `capture: legacy`; older manual usage-only records retain available metadata with unknown question counts. Historical payloads are never reconstructed. The UI displays this data within the stock/crypto window, with a clearly labeled global scope when the selected asset has no calls. Reads never invoke or retry inference.

## Operator activation

This feature needs its own database tables. Vercel production builds apply the idempotent application-schema migration after a successful application build and before promotion, using server-side `SUPABASE_POSTGRES_URL` (or `DATABASE_URL`). The migration runs transactionally with lock/statement timeouts and fails the deployment if storage cannot be initialized. Local and preview builds skip this step; no build alone triggers paid processing.

1. Review the additive, idempotent event-flow migration. Vercel production builds run `db/migrate-events-production.mjs`; other environments can apply it with the full base schema through `npm run db:setup` against the intended `DATABASE_URL`.
2. Configure server-only `TYPESAFE_API_KEY` and `CRON_SECRET`. `TYPESAFE_MODEL` defaults to `jev-1.14.0`.
3. Background scoring defaults to **enabled in Vercel production** when a TypeSafe key is present and the flag is unset. Set `EVENT_SCORING_ENABLED=false` anywhere for an explicit emergency stop. Local and preview builds stay disabled unless `EVENT_SCORING_ENABLED=true` is set.
4. Deploy the authenticated event-scoring cron route. Check its response and `GET /api/v2/events` for the last successful run and saved scores. Do not claim background scoring is active until this is observed.

| Variable | Meaning |
| --- | --- |
| `EVENT_SCORING_ENABLED` | Production default on with a key; `false` stops everywhere; unset disables outside production |
| `EVENT_SCORING_DAILY_QUESTION_CAP` | Optional integer, 2–10,000 semantic questions per UTC day; unset means no limit |
| `EVENT_SCORING_DAILY_USD_CAP` | Optional positive daily reservation budget, at most 1,000 USD; unset means no limit |
| `EVENT_SCORING_REQUEST_USD_RESERVE` | Optional conservative per-request reservation, no greater than any daily cap |

**No daily spending or question limit is imposed unless explicitly configured.** Request-size, minute-rate, lease and idempotency safeguards remain in force. Dollar reservations are operator-supplied accounting bounds, not actual provider billing; they are not required and do not cap real expenditure. See [daily usage](#daily-usage) for the measured view.

The worker makes at most one bounded TypeSafe request per run, up to 100 questions after trimming and 80 KB of input. The shared adapter has a 20-second HTTP deadline and validates the exact answer-key set and every finite [0,1] probability. A PostgreSQL lease serializes workers, persistent reservations fail closed, and saved judgments prevent repeated charging for already processed candidates. Failed or ambiguous paid attempts keep their reservation and are not blindly retried. Public visitors cannot trigger the background worker.

## Daily usage

Every real TypeSafe provider attempt — background events and the manual engine alike — records a durable pending ledger row before the HTTP call. Cache hits are not attempts. The app's "Day-by-day engine usage" panel aggregates the latest seven UTC calendar days, with separate background/manual request counts, measured input/output tokens and outcomes.

Estimated USD is a **known priced subtotal**, never an invoice total. It multiplies the returned model's measured input tokens by the rate snapshot stored per request (`$0.042` per million input tokens for `jev-1.14.0`/`jev-1.13.0`; output free, per [official pricing](https://docs.typesafe.ai/models)). Failed, interrupted, pending and unrecognized-model attempts are counted as unknown cost, never as zero. Tracking begins when the ledger migration first runs; earlier spend and other applications on the same provider account are not included. The provider's own dashboard is authoritative for the actual bill.

Disabling background processing does not disable the manual workbench; its explicit POST retains its separate rate limits. Event scoring never creates notifications or trades and does not restore the retired generative research or future-price prediction endpoints.

## Coverage and verification

The 2,116-topic catalog describes available retrieval identities, not full TypeSafe evaluation coverage. Only stored, bounded candidates can be scored; missing upstream reporting cannot be discovered by this layer. Headline metadata is not full article text. Market context is also provider-limited: equities and listed funds use identified share observations; supported crypto assets have provider IDs; unsupported index/commodity/yield readings are not relabeled as dollar share prices.

Offline tests and browser fixtures check routing, probability display, budget failure, idempotency and source preservation without paid inference. They do not validate semantic accuracy. Before relying on scores operationally, label held-out entity collisions, revised reports, syndicated duplicates, multi-topic headlines and separate events about one entity. Evaluate false merges and missed duplicates separately.

The [market spotlight](MARKET_SPOTLIGHT.md) uses 24-hour news history with adaptive decay and measured short-term returns. MCP now exposes `rarebird_scored_feed` and `rarebird_spotlight`. New event mappings ask six questions; pairs ask two. Completed historical work is not rescored. The existing per-request question cap trims batches and all new inputs/validated outputs remain captured.

## MCP useful evidence defaults

`rarebird_scored_feed` is now the latest-day accepted view: identity >= 0.90, relevance >= 0.65, materiality >= 0.40, original nullable judgments/provenance, exact-asset report filtering and stable duplicate representatives before pagination. A mixed event's displayed title comes from a retained accepted report. Saved duplicate probability >= 0.90 suppresses repetition; same-event probability alone does not. Coverage remains bounded/partial. `rarebird_news` also carries saved scores; its follow-ups use scoring-completion cursors. See [feed contracts](FEEDS.md).

REST `/v2/events` and `/v2/typesafe-data` keep the raw diagnostic contract, including rejected mappings, null scores and failures. No stored evidence is deleted or rescored by public reads.
