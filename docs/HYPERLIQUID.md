# Hyperliquid and Polymarket in Rarebird

**Implementation proposal · 17 December 2026 · Read-only first release**

A trader following BTC should be able to answer one question in a single window.

> BTC just moved. Which contracts are close to their threshold, how did the odds change, and what would 100 shares actually cost at the displayed prices?

Bring Hyperliquid perpetuals and HIP-4 prediction markets into the existing Rarebird market workspace alongside Polymarket. Reuse the news feed and the ten-minute collection cycle. **The first release adds zero TypeSafe AI calls.** This document describes proposed changes against [Rarebird commit b6554e8](https://github.com/thepeternemec/rarebird/tree/b6554e897f661efbe5898d7756c36e1f3ac8e713). No live integration or new spending is enabled by this document.

## 1. The trader experience

Keep one prediction market screen at `/app/markets`. Add **All venues**, **Polymarket** and **Hyperliquid** filters. Search by asset or contract. Preserve the current selection on refresh and make a shared URL reopen the same venue, contract and side.

| In the selected market | What to show |
| --- | --- |
| Contract | Venue and deployer, exact question, side, threshold, settlement reference, averaging window and expiry in UTC |
| Available prices | Best bid and ask, spread in cents, displayed size and estimated average fill for 100 shares before fees |
| Underlying | Hyperliquid perp mark, measured price move, change in open interest and funding with its interval |
| What changed | One sentence about the underlying and the contract over the same observed window. Show the data time for each |
| Evidence | One relevant headline with publisher and publication time. Expand for original sources, matching status and expiry |
| Next action | Open the exact contract on its venue. Hide the link if the destination cannot be verified |

On mobile, keep the question, expiry, spread and headline visible before the detailed book. On the crypto asset page, link to related contracts by exact asset ID. Keep the homepage's existing coverage and cost unchanged until the app passes the release checks.

### Why depth matters

A historical Hyperliquid book for outcome `76193`, side `0`, illustrates the first useful feature. At **2026-12-17 21:30:00 UTC**, the BTC $46,000 threshold contract showed a 45.2¢ bid and 52.6¢ ask. The first three ask levels were as follows.

| Price | Shares available | Shares included in estimate |
| ---: | ---: | ---: |
| 52.6¢ | 40 | 40 |
| 53.8¢ | 26 | 26 |
| 54.9¢ | 50 | 34 |

The spread was **7.4¢**. Buying 100 shares against that snapshot would have cost **53.694 USDC before fees**, averaging **53.694¢** per share. Only 40 shares were displayed at the best ask. The UI should say “Wide spread · only 40 shares at 52.6¢.” Use this observation as a test fixture only. Never serve it as a fallback quote.

## 2. Bound the work

These are proposed ceilings for the Hyperliquid addition. Measure actual response sizes and latency during rollout.

| Resource | First-release limit |
| --- | --- |
| Schedule | Existing authenticated ten-minute cron, at most 144 scheduled intervals per UTC day |
| Provider requests | One outcome catalog, one perp context batch and at most two outcome books per interval. Maximum **4 × 144 = 576** additional HTTP requests per day. Visitors trigger none |
| Time and transfer | Two concurrent requests, 4 seconds per request, 8 seconds total. Cap decoded catalog at 1 MiB, contexts at 512 KiB and each book at 64 KiB. Abort oversize bodies while streaming. No immediate retries |
| Coverage | BTC, ETH, SOL and HYPE perp context when available. At most two quoted HIP-4 contracts across all four assets per cycle |
| Storage | At most 32 KiB of normalized additions inside the existing 2,000,000-byte snapshot. No new database, write loop or raw book archive |
| Retention | Eight recent samples per tracked series for short comparisons. Keep the existing 12-hour evidence limit. Prune samples older than 70 minutes. Do not infer a 24-hour change from short samples |
| TypeSafe AI | Zero additional scheduled or automatic calls. Preserve the pipeline's two-call batch limit and 288 calls / 13,000 questions per UTC day in low-usage mode |
| Visitor activity | No model calls from loading, searching, scrolling, filtering or changing contracts. No server WebSocket or per-visitor provider fan-out |

At the payload caps, 144 batches could transfer up to 234 MiB of decoded provider data per day. This is a safety ceiling. Measure actual usage and observe [Hyperliquid’s weighted rate limits](https://hyperliquid.gitbook.io/hyperliquid-docs/for-developers/api/rate-limits-and-user-limits) separately. Log byte counts, request count, duration and dropped rows. Skip Hyperliquid when the snapshot has no room or the worker lacks time. Preserve existing stock, crypto and news coverage first.

## 3. Collection and normalization

Use the existing lease in `apps/api/src/lib/refresh.ts`. Gate the new adapter behind a proposed server flag `RAREBIRD_HYPERLIQUID_ENABLED` (default `false`), the production environment check and the existing pipeline switch. Only the lease owner may call the provider.

1. In a new `apps/api/src/lib/hyperliquid.ts`, send the first two requests concurrently to [Hyperliquid's public info endpoint](https://hyperliquid.gitbook.io/hyperliquid-docs/for-developers/api/info-endpoint) with HTTP POST and JSON. No wallet, trading credentials or order submissions.
2. Parse [outcome metadata and side identifiers](https://hyperliquid.gitbook.io/hyperliquid-docs/for-developers/api/asset-ids). Index questions and their member outcomes before filtering. The [HIP-4 mechanics](https://hyperliquid.gitbook.io/hyperliquid-docs/hyperliquid-improvement-proposals-hips/hip-4-outcome-markets) allow different side labels and settlement structures. Only standalone binary threshold contracts with verified rules qualify in v1. Skip touch, scalar, bucket, fallback and unknown templates.
3. Join the [perpetual contexts](https://hyperliquid.gitbook.io/hyperliquid-docs/for-developers/api/info-endpoint/perpetuals) to their own universe by array position after validating alignment. Map the exact provider symbol to a verified Rarebird asset. Keep mark, oracle and last trade distinct. Never substitute a CoinGecko price for a settlement reference.
4. Select contracts expiring in 1–48 hours. Prefer the eligible contract nearest the reference price per asset, then the two smallest absolute percentage distances overall. Break ties by expiry and stable ID. Keep the prior selection for a second sample while still eligible. Clearly label limited coverage. If the exact settlement reference is unavailable, skip distance ranking for that contract. Never fetch the entire catalog of books.
5. Read one chosen side per selected contract. Use the book timestamp and retain at most five levels per side. The two sides share liquidity. Do not sum complementary books. Publish once through the existing snapshot pointer.

| Read | JSON body | Keep |
| --- | --- | --- |
| Outcome catalog | `{"type":"outcomeMeta"}` | Outcome ID, deployer or venue, side labels, question membership, quote token, rule fields |
| Perp context | `{"type":"metaAndAssetCtxs"}` | Symbol, mark, oracle, funding, open interest, 24-hour notional volume |
| Outcome book | `{"type":"l2Book","coin":"#761930"}` | Exchange time, bids and asks with quantities. This ID is illustrative |

Derive the book coin as `"#" + (10 * outcomeId + sideIndex)` using the provider's side order. Validate the label before displaying YES or NO. Use decimal arithmetic for amounts and preserve units. For sources without a timestamp, record receipt time explicitly. Never invent an observation time.

### Data and route boundaries

- Add an optional versioned `hyperliquid` section in `apps/api/src/lib/memory.ts`. Older snapshots without it must remain readable. Preserve the existing spot quote schema. Store perp context separately by asset ID, books by venue, outcome ID and side, and observations by rule hash.
- Keep existing Polymarket IDs, URLs and `markets[]` shape in `apps/web/app/api/markets/route.ts`. Preserve the existing Gamma request for up to 200 rows with 300-second revalidation. Add an opt-in `?include=hyperliquid` variant for the workspace with a separate `hyperliquid` block and per-source status. Read only the compact published snapshot through shared cache. Never expose the private Blob URL or usage ledger.
- Isolate failures. If Gamma fails, the combined view can still return current Hyperliquid data. If Hyperliquid fails, keep Polymarket usable. Preserve existing behavior for callers without the query option. Use the same cached Gamma request key for both variants.
- Extend `apps/web/lib/prediction-evidence.ts` with a discriminated venue type. Use namespaced selection keys such as `hyperliquid:76193:0`. Keep legacy Polymarket links working. In `apps/web/components/site/signals-view.tsx`, use one combined fetch and the current evidence feed. Deduplicate reports by report ID or known story cluster across venues.
- Each source has its own freshness clock. Expire Hyperliquid observations after 12 minutes or at contract expiry, whichever comes first. The combined cache must expire by the earliest included deadline, capped at 30 seconds. Hide expired values on the client even when a tab stays open. Show missing numbers as unavailable and preserve genuine zeros.

## 4. Signal rules

Use deterministic calculations. The following thresholds are initial display filters to test, not calibrated predictions.

| Finding | Required calculation or condition |
| --- | --- |
| Near threshold | Absolute distance at most 1% using `100 × (reference / threshold − 1)`. Show signed distance. Omit if the reference cannot be reproduced |
| Positioning changed | Open interest in base units changes by at least 3% in either direction over two samples 8–12 minutes apart. Require a positive baseline. Rising open interest alone gives no long/short direction |
| Odds moved | Same contract, side and rule hash. Display `100 × (new midpoint − old midpoint)` in percentage points with the actual elapsed time |
| Worth reviewing | Near threshold, underlying moved at least 0.5% in magnitude, and midpoint changed less than 2 percentage points. Require aligned snapshots, with at most 60 seconds between book and underlying reads at each endpoint |
| Thin book | Spread above 3¢, or fewer than 100 shares offered in retained levels. Display liquidity warning and suppress “Worth reviewing” |

Reject non-finite prices, nonpositive sizes, crossed books, missing sides, expired contracts and out-of-order samples. For insufficient depth, display the available quantity and withhold the full-size estimate. Compute a spread only from a valid two-sided book. Show a mark as context when a contract settles on trades or an average. Avoid implying a guaranteed fill, causal news explanation or pricing error.

### When two venues look similar

Follow the [Polymarket resolution rules](https://docs.polymarket.com/concepts/resolution) and the specific Hyperliquid contract specification. Compare underlying, threshold, strict versus inclusive comparison, observation method, price source, window, UTC expiry, side direction, payout currency, and cancellation or fallback terms. Different or unknown rules mean **Related only**. A BTC touch by Friday and a BTC closing price on Friday are distinct events.

V1 displays related contracts side by side. Withhold executable price gaps until both venues have synchronized, size-aware books, verified equivalent terms and applicable costs. A cached Gamma price and a Hyperliquid ask do not meet that standard.

## 5. TypeSafe AI policy

Reuse accepted evidence with identity ≥ 0.90, relevance ≥ 0.65 and materiality ≥ 0.40. A matching ticker only identifies a candidate. Keep asset evidence distinct from a verified match to a contract's resolution rule.

**V1** keeps the existing manual Polymarket analysis unchanged. No Hyperliquid judge calls. When there is no qualifying report, show “No matched headline” alongside valid price observations.

**Optional later release** adds an explicit **Analyze evidence** action using the existing `/api/markets/judge` handler and `apps/api/src/lib/markets-judge.ts`. Share the existing manual ceiling of 40 calls and 240 questions per UTC day across both venues. Do not allocate a second budget. Resolve the contract and evidence server-side and include up to three distinct reports.

Ask Jev whether each report concerns the exact event and time window, whether it changes the case for a named outcome, and which details conflict with the resolution rule. Require structured output with evidence IDs and allow “unclear”. No probability forecasts.

Cache by venue, contract, rule hash, ordered report IDs and content hashes, model and prompt version. Keep fluctuating quotes out of this evidence-only evaluation. Coalesce concurrent duplicates, reserve usage before calling and retain failed reservations. Expire results with the earliest evidence or contract deadline. On exhaustion, keep the market and source links accessible.

## 6. Release checklist

- [ ] **Offline fixtures** cover side ordering, recurring IDs, grouped outcomes, unsupported templates, wrong symbols, provider timeouts and the 100-share example above.
- [ ] **Budget tests** confirm at most four additional provider calls per ten-minute lease, no retries, zero additional model calls and no growth beyond the snapshot limit. Repeated page views create no Hyperliquid requests.
- [ ] **Regression tests** verify the Polymarket-only response, existing deep links, mobile layout, manual judge budget, partial outages and expiration while a tab remains open. Run `npm run check` and compare against the recorded baseline.
- [ ] **Production trial** enable collection only after review. Inspect two consecutive batches for matched IDs, correct timestamps, actual bytes, duration and zero additional Jev usage. Enable the workspace only after those checks pass using a separate proposed `RAREBIRD_HYPERLIQUID_UI` switch, also off by default.
- [ ] **Rollback** disable both flags, omit its section on reads and prune it next refresh. No database migration or changes to the existing cron.
- [ ] **Evaluate usefulness** track aggregate counts of suppressed thin books, verified matches and contracts opened. Before making predictive claims, separately evaluate whether flagged contracts reprice more often than comparable unflagged ones after spreads and fees.

Defer wallet connections, order execution, whale monitoring and autonomous trading. If fresher detail becomes necessary, prototype one [browser order-book subscription](https://hyperliquid.gitbook.io/hyperliquid-docs/for-developers/api/websocket/subscriptions) for the selected contract only. Close it on tab hide, navigation or expiry. Keep streaming off the homepage and out of server workers.
