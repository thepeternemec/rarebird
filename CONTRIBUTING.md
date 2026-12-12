# Contributing to Rarebird

Use Node.js 22+ and npm workspaces. No database or paid credentials are needed.

```sh
npm ci
npm run check
npm run dev
```

Active code lives in `packages/contracts`, `apps/api` and `apps/web`. Keep the stock/crypto UI, MCP and REST on the same saved evidence. Preserve exact identities, original scores, source timestamps, partial coverage and expiry. Never turn semantic judgments into unsupported future-price probabilities.

Read [the architecture](docs/VERCEL_SNAPSHOTS.md) before changing collection, coordination or retention. Paid calls require durable reservations and explicit production-only flags. Public reads must not collect, call a model or write metering/telemetry counters. Keep the public launch pause and live pipeline flags unchanged when testing.

Tests use offline providers and an in-memory object store. Changes to freshness, cursor ordering, identity, duplicate filtering and spend coordination need corresponding behavior checks. Use Playwright only against a local test server. Do not copy production credentials or source history into fixtures.

MIT license. Pull requests should explain the concrete behavior change, relevant tests and limitations.
