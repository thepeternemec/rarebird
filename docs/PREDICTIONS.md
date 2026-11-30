# TypeSafe Jev prediction engine

The optional engine evaluates a user's binary future-event question against existing collected headlines. It is a backend foundation for a later question interface and example cards. There is no new user interface or automatic prediction schedule.

## Configure on Vercel

1. In the existing Rarebird/News Beat Vercel project's **Settings → Environment Variables**, add `TYPESAFE_API_KEY` as a server-only secret in the intended environment. Configure it directly in Vercel; do not commit it or send it in browser requests.
2. Optionally set `TYPESAFE_MODEL`. The default is pinned to `jev-1.14.0`. This integration calls TypeSafe's documented HTTP API directly and does not require an AI Gateway key.
3. Deploy this code to that same project. Existing `DATABASE_URL` configuration supplies collected news. The existing Node.js catch-all serves both endpoints within its 60-second function limit; the provider request has a 15-second deadline and no automatic retry.
4. Read `GET /api/v2/predictions`. `configured: true` means a key is present, not that its validity or provider billing was tested. GET makes no TypeSafe requests.
5. Run one explicit POST with current evidence to check credentials and provider behavior. Each POST can consume TypeSafe credits and sends the bounded question, resolution criteria, asset identities, headline text, sources, links and timestamps to TypeSafe. Review any provider licensing restrictions before connecting additional licensed feeds.

Local development uses the same variables in `apps/web/.env.local`. Do not prefix secrets with `NEXT_PUBLIC_`.

## Example requests

Get the three ready-to-copy requests (NVIDIA revenue guidance, Apple repurchase authorization, Bitcoin ETF approval):

```sh
curl https://news-beat.vercel.app/api/v2/predictions
```

Each example is explicitly `not_evaluated`; none contains an invented model probability. Send its `request` object as the POST body, or provide your own:

```sh
curl https://news-beat.vercel.app/api/v2/predictions \
  -H 'Content-Type: application/json' \
  --data '{
    "question": "Will NVIDIA announce an increase in its revenue guidance during the forecast window?",
    "horizon_hours": 720,
    "resolution": {
      "yes": "NVIDIA publicly raises its revenue guidance during the forecast window.",
      "no": "No public increase in NVIDIA revenue guidance is announced by the deadline."
    }
  }'
```

Use one observable event and mutually exclusive yes/no criteria. The forecast window starts at the response's `generated_at` and ends at `resolves_at`; use these exact times when eventually checking the outcome. If a question mentions its own deadline, make it agree with `horizon_hours`. Supply explicit catalog `beat_ids` to disambiguate names or compare assets. Unknown or colliding identities return clarification before any provider request.

## Read a result

- `evaluated`: `estimate` holds `probability_yes`, its complement `probability_no`, and `likely_yes` (≥0.7), `likely_no` (≤0.3), or `uncertain`. These starting thresholds are visible in `prediction-policy.ts`.
- `needs_clarification`: the asset is unresolved or Jev does not clearly recognize a single resolvable binary event. `estimate` is null.
- `insufficient_evidence`: at least one requested asset lacks fresh eligible headlines, or Jev does not clearly find event-specific information. `estimate` is null. Missing coverage prevents a provider call entirely.
- `not_configured` (HTTP 503): the server lacks `TYPESAFE_API_KEY`; no data was sent to TypeSafe.
- HTTP 400/413: invalid JSON, request fields or oversized body. HTTP 502/503 provider errors are errors, never zero-probability answers.

The response includes the actual returned model, token usage, provider request ID when available, a SHA-256 hash of the exact submitted JSON, the eligibility judgments, source evidence and limitations. Model questions and thresholds are centralized in `apps/api/src/lib/prediction-policy.ts`. API keys and raw provider error bodies are never returned. Request/response content is not persisted by this integration.

The engine reads up to eight qualified recent lead headlines per asset from the existing 24-hour story window. It excludes stale feeds, old/future/invalid publication timestamps and unrelated assets. It makes one TypeSafe request with three parallel Noul judgments: the event estimate, whether the question defines a binary future event, and whether the evidence bears on that event. Code publishes an estimate only when both eligibility judgments reach 0.7. An uncertain event estimate is a valid result and remains visible.

## Limits and later work

`probability_kind: unvalidated_model_estimate` is deliberate. TypeSafe's Noul output is a model judgment about supplied state; it has not been validated here as a frequency of future financial events or profitable trades. News evidence links identify what was supplied, not proof of a future outcome. Headline repetitions are not independent confirmation. This version has no automatic resolution, prediction history, backtesting, user question UI, or connection to screener alerts.

The collector currently uses Google News RSS (or the existing optional NewsAPI provider), not RavenPack. A future RavenPack adapter should preserve provenance and check data entitlements before sending licensed content to another provider. No RavenPack credentials or ingestion paths are added here.

Public REST calls retain the existing address/key rate limiting. There is no new prediction billing scheme or global provider budget in this change. Operators should set provider-side usage limits before enabling broad public traffic.

Before treating estimates as forecasts, record predictions prospectively, fix objective resolution rules, resolve outcomes after their deadlines, and evaluate held-out calibration and Brier scores against a baseline. Local tests use mocked TypeSafe responses and exercise behavior without spending credits; they cannot establish Jev's forecasting performance.

Sources: [TypeSafe HTTP API](https://docs.typesafe.ai/api/system-one.md), [Noul](https://docs.typesafe.ai/primitives/noul.md), [models and limits](https://docs.typesafe.ai/models.md).
