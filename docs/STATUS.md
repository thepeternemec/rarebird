# Current implementation status

**2,116 topics** in the bundled identity catalog: 1,528 US-listed equities, 502 crypto assets and 86 index, commodity, bond and ETF topics. Catalog membership is not a guarantee of prices or scored news.

The Vercel snapshot implementation is under development. It preserves stock/crypto windows and five shared MCP/REST capabilities, replaces PostgreSQL and minute workers, and enforces a twelve-hour evidence serving window. Public app/API/MCP access and live collection remain paused. No old dataset is migrated.

Builds and offline tests require no database or provider credentials. Live source coverage, Vercel Blob provisioning and production performance must be evaluated separately from deterministic offline tests. No fixed cost or performance parity is claimed.

See [architecture and activation](VERCEL_SNAPSHOTS.md), [interface](CORE_API.md), [pause policy](PAUSED.md) and [development](DEVELOPMENT.md).
