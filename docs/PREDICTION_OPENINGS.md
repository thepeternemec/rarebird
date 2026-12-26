# Prediction openings

The front door is one feed. `/` and `/app` render the same `PredictionFrontpage`
surface from the same saved snapshots. It puts stocks, crypto, Polymarket and
Hyperliquid in one reading order instead of four disconnected lists.

## The one feed

`apps/web/lib/prediction-openings.ts` is a pure, shared builder. It consumes
only the already-public attention feed and the combined `/api/markets` read:

- accepted Jev-scored attention assessments for equities and crypto;
- Polymarket questions with accepted asset-evidence candidates;
- live Hyperliquid contracts from the normalized saved book; and
- the browser's own read timestamp, so expired evidence is withheld.

The default view shows up to six signals with representation across the
available markets. Developing stories lead, followed by the remaining
signals in evidence-quality and saved priority order. The Developing filter
includes qualifying signals beyond the first six. Each opening sends at most
three distinct evidence items to Jev.

## What counts as developing

A development requires an accepted, attributed report less than one hour old,
with saved Jev novelty of at least 0.70 and materiality of at least 0.55.
The usual identity and relevance gates still apply. The clock starts at
publication. A repeated price tick, late scoring or a new page view cannot
restart it. Routine price recaps stay in ordinary coverage.

A follow-up needs a separate earlier report on the same asset and an existing
Jev comparison with same-event score at least 0.80 and duplicate score below
0.50. These reports get a small priority boost. Priority halves every 30 minutes.
A flagged move or a sampled excursion of 1% or more around publication sends
the story to regular coverage. Sparse snapshots can miss price changes.
A developing label says nothing about whether news is priced in.

The same rules prioritize the worker’s existing assessment slots. There are
no additional model requests, questions or scheduled jobs. The browser saves
one snapshot timestamp in local storage to identify developments published
since the last visit. Storage is optional. No server-side user history is needed.

Opening candidates use accepted news for the exact asset. The newest saved
judgment wins, even when it rejects an older match. Repeated headlines count
once. Reports leave the feed at their own deadline or after twelve hours,
whichever comes first. Polymarket readings use a five-minute snapshot limit
and carry the resolution terms and deadline. Hyperliquid readings preserve
the settlement reference and averaging period.

Browsing and searching use saved data. Closing and reopening a prediction
on the same page reuses the pending request or current result. The browser
clears reads on refresh and expires them at the earliest input deadline.
Failed reads require an explicit retry. No polling or model calls run on expiry.

## User-driven questions and watching

The “Ask your own question” field searches the full current candidate index —
not only the six cards chosen for the front page. A ticker, company/coin name,
market question, keyword or pasted market link is matched locally against
subjects, titles, the positive case, venue and accepted evidence headlines. A
single ordinary match opens directly. Broad development questions such as
“What’s hot in crypto?” always show local results for the reader to choose. A submitted query with no match says so and lists what kinds of input
the saved snapshot can answer instead of inventing an answer. The question text
is shown verbatim in the opening dialog (“You asked”).

Stars on the cards and **Watch this** in the dialog use the same local watchlist. Watches hold only the candidate id,
title, subject, last verdict and market value in localStorage for this browser
(up to 12). On a new snapshot the watch strip compares the current verdict and
market value with what was saved: changed reads are marked, removed candidates
are labelled “not in this snapshot”, and clicking a live watch opens it again.
There are no background notifications or server-side watch records, and the
browser storage failure path never blocks the feed.

## Finding and sharing a signal

Latest reports sorts stock and crypto news by original publication time.
Venue, market and watch filters use the same snapshot. A star saves a card
without opening a prediction. Sharing uses the OS share sheet, X, Telegram,
clipboard or a timestamped PNG rendered in the browser. Notes stay in the
outgoing message, outside the link and image.

Links use `/app?signal=<candidate-id>&report=<lead-report-id>#openings`.
Quote-only cards omit the report. The recipient sees the newest snapshot for
the same candidate and lead report. If that pair is absent, the page explains
that the signal has rolled off. These links create no server records and
never open a paid read on arrival.

## Opening a prediction

`POST /api/predictions/open` accepts only a bounded `{ id }`. The server
rebuilds the candidate from public snapshots. Missing or expired candidates
return `409`. Search text stays in the browser.

1. The route checks activation and candidate availability. An optional Gateway
   balance check can select the Jev-only path. An inconclusive probe leaves
   Astra eligible.
2. With TypeSafe configured and fresh inputs, Rarebird reserves one daily
   slot in `rarebird/v1/prediction-opening-usage.json` using a conditional write.
   An uncertain upstream result still counts toward the daily limit.
3. Jev 1.16 (`jev-1.16.0`) judges direction, strength, fit and possible surprise
   in one typed request. The receipt preserves those judgments.
4. A directional brief requires at least one accepted report, a fit score of
   0.65 or higher, at least moderate strength and a clear direction. Otherwise
   the opening shows insufficient evidence and skips Astra. These thresholds
   are screening rules. They do not measure forecast accuracy.
5. For eligible openings with Gateway access, `openai/gpt-6.3-astra` writes a
   brief under a strict JSON schema. Missing credentials or insufficient credit
   select a labelled Jev-only brief. The server checks expiry before each
   model call and again before returning the result.

The returned prose is labelled as research analysis. It is not a personalised
recommendation, calibrated outcome probability, guarantee, trade or instruction.
The market price shown is the crowd's quote and stays labelled that way.

Jev 1.16 is pinned for this new opening task. The incumbent saved attention
scoring remains on its existing pinned 1.14 model so previously evaluated
thresholds and history are not silently mixed. The response always reports the
model that answered.

## Authentication and activation

The opening route reads the per-request `x-vercel-oidc-token` header produced by
Vercel Functions (or `AI_GATEWAY_API_KEY` / `VERCEL_OIDC_TOKEN` for a local
deployment). No new secret is required and no credential is sent to the client.
The Vercel AI Gateway receives the OIDC token as its bearer credential.
The Gateway needs a positive credit balance for every call, including BYOK.
The free feed and saved Jev evidence continue to work independently of Gateway credit.

Opening is off unless the production flag `RAREBIRD_PREDICTION_OPEN_ENABLED=true`.
`RAREBIRD_OPEN_DAILY_CAP` optionally sets the shared daily allowance (1–200,
default 60). The existing `TYPESAFE_API_KEY` is required. The route has a
60-second function ceiling, a 25-second Astra deadline and the TypeSafe
adapter's existing 20-second deadline. Failed or ambiguous attempts consume
their reserved slot; the endpoint does not blindly retry.

The app is free during early access. AI briefs draw from the shared daily
allowance above. Starting in 2027, Rarebird plans to offer unlimited app
usage, including AI briefs, for **$3.99 per month** (`APP_MONTHLY_PRICE` in
`apps/web/lib/pricing.ts`). The separate planned API and MCP request rates
are listed on the [pricing page](https://www.rarebird.network/pricing#agents).

Billing remains disabled. Publishing the planned price does not start a
subscription or change the current model budget, access rules or schedule.

The static pricing page can link to Stripe-hosted checkout after January 1,
2027 UTC. Leave `RAREBIRD_STRIPE_CHECKOUT_ENABLED` unset during early access.
Before launch, verify account linking, subscription fulfillment, cancellation
and entitlement checks. These are separate from the checkout link.
When ready, set `STRIPE_UNLIMITED_PAYMENT_LINK` to the live
`https://buy.stripe.com/…` link for the monthly plan, set
`RAREBIRD_STRIPE_CHECKOUT_ENABLED=true` and rebuild. No Stripe secret
belongs in either value. Rebuild with the flag disabled to hide checkout.

## Comparing odds

Markets shows a Kalshi order book preview alongside Polymarket. Discover and the
homepage prioritize matches by absolute Yes ask gap, one question per event.
The signed gap is the Polymarket best Yes ask minus the Kalshi best Yes ask,
in percentage points before fees. It does not account for size or guarantee
that both quotes can be filled. Both sides must have an open, two-sided book.

The ten-minute worker requests one page each of KXFEDDECISION and KXBTCD,
plus one multi-ticker page for the 2027 NBA champion, 2028 Republican and
Democratic presidential nominations. It takes turns across topics and keeps
up to 48 regular books within the existing 48 KB budget.
The full markets read supplements Gamma’s volume ranking with a single
cached batch of 48 reviewed market IDs when the corresponding Kalshi quotes
are present. Both Gamma requests use shared five-minute cache keys.
The lightweight home projection omits Kalshi. The regular board only reloads
when opened or refreshed.

Each outcome in `apps/api/src/lib/kalshi-targets.ts` binds a Kalshi ticker
to a Polymarket ID and checks the edition, outcome, deadline and reviewed
rules. Changes to a template require review. The board calls out different
cancellation, tie, suspension and withdrawal terms. Comparing who wins a
nomination is separate from comparing who wins an election or takes office.
Expired editions need to be replaced with reviewed IDs for a new season.

On the regular board Kalshi quotes expire after 12 minutes and Polymarket quotes after 5 minutes,
or sooner at contract close. The observation times must be within 5 minutes.
Matches require a unique Yes outcome on each venue. Strict matches check
question, settlement text, strike label, source and deadline. BTC contracts
with different benchmarks or averaging windows remain separate.

Reviewed Fed templates also compare the same meeting's hold and exact 25 bp
move in each direction. These carry a visible rules warning about close time,
rounding and cancellation. Unreviewed template changes disable that mapping.
A >25 bp bucket is never treated as 50+ bp. A manual comparison remains
optional for unpaired questions and stays in the dialog.

The operator must authorize public data usage before setting `kalshi` in
`deployment-mode.json`. Collection also requires the production pipeline,
low usage mode and the existing authenticated refresh lease. Set
`RAREBIRD_KALSHI_ENABLED=false` to stop collection and serving without
affecting the other venues. The authorization is specific to Rarebird.

### Crypto 15m

A dedicated worker checks BTC, ETH, SOL, XRP, BNB, DOGE, HYPE and ZEC
every minute with one Kalshi batch and one [Polymarket order book batch](https://docs.polymarket.com/api-reference/market-data/get-order-books-request-body).
Gamma supplies contract identities once per complete quarter. Its displayed
prices can lag the books and never enter the comparison.
The [crypto board](https://www.rarebird.network/app/markets#crypto-15m)
starts with the saved `kalshi.crypto` array in the markets response.
While the Crypto 15m tab is visible it checks `GET /api/markets/crypto`
for a newer snapshot each minute. This read only returns the saved
`generated_at` and `crypto` fields. Missing or expired data returns 503.
The news feed and model scoring stay on their own ten-minute schedule.

The worker maps the UTC quarter-hour start to the corresponding Eastern
close, verifies each market's actual opening and closing times, validates
the outcome order and settlement text, and requires two open, two-sided
books. The Polymarket book timestamp and Kalshi response time must both
fall inside the interval and be at most 30 seconds old at collection. Quotes expire at the earlier of the interval end
or 90 seconds after observation. Quotes may change between samples.
Missing books and late snapshots can leave gaps, especially at rollover.

Both outcomes count an unchanged price as up. Polymarket uses the Chainlink
60-second TWAP and Kalshi uses the CF Benchmarks 60-second average. These
are related contracts that may resolve differently. They stay separate from
the Matched count, the historical CLOB series and the signal model.
The signed ask gap in percentage points is the Polymarket Up ask in cents
minus the Kalshi Yes ask in cents. Ranges that overlap or touch appear last.
The snapshot cannot establish a fill price or guaranteed return.

**Watch live** subscribes to the current verified Up token and Yes ticker
for each supported row. A live comparison requires two valid, two-sided
quotes under five seconds old and at most three seconds apart. A stale
side disappears. The UI never substitutes a minute quote for a missing
stream. [Kalshi’s ticker](https://docs.kalshi.com/websockets/market-ticker)
combines changes about once a second. A venue without a usable stream gets
a labeled public quote check at most every five seconds while someone
watches. Brief changes can go unseen.
[Relay configuration and usage limits](VERCEL_SNAPSHOTS.md#watch-live)

## Verification

`apps/api/src/lib/prediction-opening.test.ts` covers the typed Jev input,
answer labels, conditional reservation and cap, gateway credential gating,
strict structured-output validation and the complete two-provider flow with
offline transports.

`apps/web/tests/prediction-openings.test.mjs` covers the four-venue builder,
expiry withholding, missing-venue independence, the unified server render and
the `/app` entry. Browser checks use intercepted local fixtures for filtering,
return visits, expiry and explicit retries. They do not measure forecast
accuracy or verify live provider availability.
