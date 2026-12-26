# Current implementation status

**2,116 topics** in the bundled identity catalog: 1,528 US-listed equities, 502 crypto assets and 86 index, commodity, bond and ETF topics. Catalog membership is not a guarantee of prices or scored news.

The Vercel snapshot runtime powers free early access. It preserves stock/crypto windows and five shared MCP/REST capabilities, replaces PostgreSQL, and enforces a twelve-hour evidence serving window. The app, API and MCP are open. The main feed refreshes every ten minutes. A separate worker checks 15-minute crypto contracts on Kalshi and Polymarket every minute. Public reads do not trigger inference. Sign-in and billing remain disabled. No old dataset is migrated.

Builds and offline tests require no database or provider credentials. Live source coverage and production performance must be evaluated separately from deterministic offline tests. No fixed cost or performance parity is claimed.

See [architecture and activation](VERCEL_SNAPSHOTS.md), [interface](CORE_API.md), [pause policy](PAUSED.md) and [development](DEVELOPMENT.md).
