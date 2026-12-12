# Architecture

Rarebird's current implementation is the [Vercel snapshot runtime](VERCEL_SNAPSHOTS.md). It replaces the previous SQL application stores, minute workers and read-side billing/telemetry writes with private Blob snapshots, conditional batch coordination and cached reads.

There is one ten-minute batch, a twelve-hour evidence serving window and five shared MCP/REST capabilities. The existing trader workspace reads the same saved findings. Public access and live collection remain paused. No old dataset is migrated.

Read [CORE_API.md](CORE_API.md) for consumers and [DEVELOPMENT.md](DEVELOPMENT.md) to build locally.
