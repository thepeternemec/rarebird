# Hyperliquid read-only market workspace

Rarebird can show bounded Hyperliquid perp context and standalone HIP-4
threshold outcomes beside Polymarket in `/app/markets`. The integration is
read-only: no wallet, signatures, order submission, WebSocket or visitor-side
provider request exists.

## Operator switches

Both flags default to off.

| Flag | Effect |
| --- | --- |
| `RAREBIRD_HYPERLIQUID_ENABLED=true` | The existing authenticated ten-minute refresh lease may make bounded Hyperliquid info requests in production. It remains subordinate to `RAREBIRD_PIPELINE_ENABLED` and the production environment check. |
| `RAREBIRD_HYPERLIQUID_UI=true` | `/app/markets` opts into `GET /api/markets?include=hyperliquid`; `/app/crypto` may render exact-asset contract links from the same saved snapshot. |

Turning collection off clears the `hyperliquid` section on the next refresh.
Turning both switches off omits it from public reads without a migration.
Changing either flag requires a fresh server render/deployment, not a new data
store.

## Collection contract

The adapter (`apps/api/src/lib/hyperliquid.ts`) runs after ordinary stock,
crypto and reporting collection has merged, inside the existing lease. It uses
the public `info` endpoint only:

1. `outcomeMeta` (capped decoded body: 1 MiB) and `metaAndAssetCtxs` (512 KiB)
   are requested concurrently.
2. At most two outcome books (`l2Book` on `#<10*outcome+side>`, 64 KiB each)
   are requested concurrently.
3. When `deployment-mode.json` enables `minuteCandles` and both Hyperliquid
   flags are on, the same worker may fetch `candleSnapshot` alongside the books
   for BTC, ETH, SOL and HYPE. Each fresh public perp gets at most one request
   capped at 16 KiB. This adds at most four requests per ten-minute run.
   No page load, chart interaction or model call is needed to collect them.

Each request has a four-second abort and the complete attempt an eight-second
deadline. There are no immediate retries. The worker skips this addition when
the primary data leaves less than 32 KiB free or ordinary collection has used its
time budget. The estimate excludes the book being replaced and optional diagnostic
traces. The normalized addition is capped at 32 KiB. If publication exceeds 2 MB,
the oldest diagnostic traces and then the minute data are trimmed before the
other feeds.

### Reaction charts

The first fetch covers 61 completed one-minute trade bars. Subsequent
fetches request only missing minutes, normally ten. The public perp has
`minute_closes` only when all 61 consecutive closes are available, ending
at the last full minute of a fresh mark observation. Its `start` is the first
close boundary in Unix milliseconds. The mark and the last trade can differ.
The price chart falls back to sampled marks on gaps or invalid responses.
Open interest and Yes quotes stay at their observed cadence. The worker reuses these closes for the separate
[early news checks](VERCEL_SNAPSHOTS.md). HIP-4 comparisons still use marks.

Set `RAREBIRD_MINUTE_CANDLES=false` to disable just the minute reads. Before
rolling back to an older strict snapshot reader, let the current worker
publish a successful refresh with the switch off and check that the saved
block no longer has `minute_closes`.

Only protocol `Recurring` price-binary outcomes and standalone
`template:binaryPrice` outcomes with the documented field set, USDC quote
token, recognized YES/NO side ordering, supported perp symbol, valid UTC
expiry and unique outcome ID are eligible. Question members, fallbacks, touch,
scalar, bucket, sports and unknown templates are excluded. Shared helper
output retains the verified threshold rule, rule hash, exact perp symbol,
side index, venue/deployer where exposed and source metadata.

New selection prefers the closest eligible contract per asset by
`100 * (mark / threshold - 1)`, then the two smallest absolute distances.
Contracts settling on a trade TWAP do not get a substitute mark-based
distance. A first selection is retained for its second sample while the same
rule remains eligible.

## Read contract and clocks

The public snapshot includes at most two contracts and the BTC, ETH, SOL and
HYPE perp contexts that are present. It is saved inside the existing version-1
memory snapshot as optional `hyperliquid`; older snapshots remain readable.
Context receipt timestamps are explicit because `metaAndAssetCtxs` has no
timestamp. Book timestamps are the provider's millisecond `time`.

Observations expire after twelve minutes or contract expiry, whichever comes
first. Latest context/book values and derived comparisons are filtered again
at read time, including in an already open tab. Eight samples per series are
retained for comparisons and samples older than seventy minutes are pruned.
No 24-hour change is inferred from them.

The combined route preserves the existing Polymarket-only response and uses
the same cached Gamma request for both variants. Its opt-in response includes
separate `polymarket`, `hyperliquid` and `sources` status so either venue can
fail without hiding the other. The response cache deadline is capped at thirty
seconds and derived from the earliest included deadline.

## Deterministic signals

These are display filters, never probabilities or forecasts:

| Signal | Rule |
| --- | --- |
| Near threshold | Absolute mark distance ≤ 1% for a rule with an exact mark reference, shown signed. |
| Positioning changed | Open interest in base units changes ≥ 3% between current and baseline samples 8–12 minutes apart; baseline must be positive. |
| Odds moved | Same contract, side and rule hash: `100 * (new midpoint - old midpoint)` percentage points over actual elapsed time. |
| Worth reviewing | Near threshold, aligned book/mark endpoints within 60 seconds each, underlying move ≥ 0.5% and midpoint move < 2 percentage points; suppressed by a thin book. |
| Thin book | Spread > 3¢ or fewer than 100 shares offered across retained ask levels. |

The 100-share fill estimate walks retained ask levels in price order using
decimal arithmetic. It reports total USDC and average cents before fees. If
fewer than 100 shares are available, only the available quantity is shown and
the full-size estimate is withheld. A two-sided book outside 0–1, crossed,
empty, malformed, stale or out-of-order is rejected.

## Evidence and UI

The workspace uses one combined market read plus the existing attention feed.
Hyperliquid evidence is joined by exact saved `beat_id`, not by ticker alone.
Reports and duplicate normalized headlines are deduplicated across venues.
Evidence stays labeled “asset evidence”; it is not a verified match to a
contract's resolution rule. Hyperliquid contracts never enter the manual
Polymarket judge endpoint, so loading, searching, filtering, selecting a
contract or refreshing the page calls no model.

`hyperliquid:<outcome>:<side>` is the stable contract selection key and is
stored with the venue filter, selected side and search in the shareable URL.
Polymarket keeps its legacy links and the existing manual analysis action.
The mobile summary puts the question, UTC expiry, spread and latest headline
before the detailed book. A verified direct destination is not currently
known from the info catalog, so no “Open contract” link is fabricated; the
page links the official documentation and distinguishes the perp mark,
oracle and settlement reference.

## Rollout checks

1. Keep both flags off until the production build and offline protocol/budget
   tests pass.
2. Enable only `RAREBIRD_HYPERLIQUID_ENABLED` for a trial. Inspect two
   consecutive `hyperliquid` diagnostics in the refresh result: request
   count, decoded bytes, duration, dropped rows, selected contracts and book
   success. Confirm matching perp identities, timestamps and zero additional
   model usage.
3. Enable `RAREBIRD_HYPERLIQUID_UI` only after those reads are trustworthy.
   Check desktop/mobile, venue filtering, query restoration, missing data,
   expiry while the tab stays open and both single-venue outage states.
4. Disable both flags to roll back reads; the next lease publication removes
   the saved section. No database migration or schedule change is involved.
