> Historical PostgreSQL implementation. This playbook does not configure the current runtime. See [Vercel snapshots](VERCEL_SNAPSHOTS.md) and do not start its retired workers or migrations.

# Retired prediction engine

The headline-only future-event experiment is retired. Both GET and POST `/api/v2/predictions` return HTTP 410 (`feature_removed`). Legacy forecast, Kumo and stock-model APIs remain retired as well. They do not invoke TypeSafe or expose old forecasts.

The first replacement is the [TypeSafe asset engine](ASSET_ENGINE.md): inspect whether each raw collected headline refers to an exact catalog asset, then inspect market relevance. These probabilities are semantic judgments, not forecasts of price or future events. The app is at `/app/engine`.
