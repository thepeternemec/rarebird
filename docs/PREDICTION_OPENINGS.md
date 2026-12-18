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

The builder normalizes each candidate to a subject, title, market value,
evidence quality, a plain-language guidance read, a destination and **at most
three** prompt evidence items. It returns at most six cards, alternating across
the four venue classes so one class cannot crowd out the others. Card order is
editorial: evidence-quality band first, then the saved signal's own priority.
It is never presented as a probability, and priorities from unlike market
scales are not claimed to be commensurate.

The front page shows a loading sketch, an honest empty state and a partial-source
note when one upstream venue is missing. Feed reads never invoke a model.
Opening is the only action that does.

## User-driven questions and watching

The “Ask your own question” field searches the full current candidate index —
not only the six cards chosen for the front page. A ticker, company/coin name,
market question, keyword or pasted market link is matched locally against
subjects, titles, the positive case, venue and accepted evidence headlines. If
there is exactly one match it opens directly; with several matches the reader
chooses. A submitted query with no match says so and lists what kinds of input
the saved snapshot can answer instead of inventing an answer. The question text
is shown verbatim in the opening dialog (“You asked”).

The dialog has a **Watch this** toggle. Watches hold only the candidate id,
title, subject, last verdict and market value in localStorage for this browser
(up to 12). On a new snapshot the watch strip compares the current verdict and
market value with what was saved: changed reads are marked, removed candidates
are labelled “not in this snapshot”, and clicking a live watch opens it again.
There are no background notifications or server-side watch records, and the
browser storage failure path never blocks the feed.

## One opening = Jev 1.16 + GPT-6.3 Astra

`POST /api/predictions/open` accepts only a bounded `{ id }` for a candidate
currently rebuilt from the same public snapshots. If the snapshot has moved
and that id is gone, it returns `409`; it never accepts arbitrary prompts or
market facts from the browser.

The endpoint then, in order:

0. Reads the Gateway credit balance. A known zero balance returns
   `opening_gateway_credit_required` before any reservation or Jev request. A
   failed probe is treated as unknown, not as proof of an empty account.
1. Reserves one conditional durable daily slot in Blob storage
   (`rarebird/v1/prediction-opening-usage.json`). A returned slot is never
   refunded because an upstream outcome is uncertain.
2. Asks **Jev 1.16 (`jev-1.16.0`) by TypeSafe AI** one bounded typed request:
   evidence direction (Choice), evidence strength (Score), candidate fit (Noul)
   and possible surprise in the snapshot (Noul). These are semantic evidence
   judgments, not event probabilities.
3. Hands the original snapshot facts, accepted evidence and Jev's normalized
   typed answers to **`openai/gpt-6.3-astra`** through Vercel AI Gateway's
   Responses API with a strict JSON schema. The prompt treats all candidate
   text as untrusted data and forbids invented facts, numbers, sources, price
   targets or certainty.
4. Validates the response against a bounded Zod contract and returns its
   narrative, evidence, model attribution, token counts, receipts and quota.

When the Gateway balance is empty, the endpoint still makes the Jev call and
returns a **clearly labelled Jev-only opening**: a deterministic rendering of
the typed reading (`synthesis: "jev_only"`, `astra: null`, plus
`jev_only_brief`). It never claims that Astra wrote it. The UI shows an amber
notice and says “GPT-6.3 Astra unavailable”. The same opening uses the full
Astra path as soon as the Gateway has a positive balance — no redeploy or
configuration change.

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
If the team balance is empty the opening is rejected before the Jev step; the
free feed and saved Jev evidence continue to work.

Opening is off unless the production flag `RAREBIRD_PREDICTION_OPEN_ENABLED=true`.
`RAREBIRD_OPEN_DAILY_CAP` optionally sets the shared daily allowance (1–200,
default 60). The existing `TYPESAFE_API_KEY` is required. The route has a
60-second function ceiling, a 25-second Astra deadline and the TypeSafe
adapter's existing 20-second deadline. Failed or ambiguous attempts consume
their reserved slot; the endpoint does not blindly retry.

The `/pricing` page makes the opening the unit of value:

- browsing the one feed and reading saved evidence are free;
- one explicit opening is planned at **$0.25** (`OPENING_PRICE` in
  `apps/web/lib/pricing.ts`) and includes one Jev request plus one Astra brief;
- billing remains disabled, so early-access openings are free within the
  daily allowance; and the page labels the price as planned, never as an
  active charge.

No subscription, checkout, account key or new scheduled job is introduced.

## Verification

`apps/api/src/lib/prediction-opening.test.ts` covers the typed Jev input,
answer labels, conditional reservation and cap, gateway credential gating,
strict structured-output validation and the complete two-provider flow with
offline transports.

`apps/web/tests/prediction-openings.test.mjs` covers the four-venue builder,
expiry withholding, missing-venue independence, the unified server render and
the new `/app` entry. Production verification additionally clicks a live
opening and checks the actual returned Jev/Astra attribution.
