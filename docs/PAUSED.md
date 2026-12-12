# Public access and pausing

Free early access uses `deployment-mode.json` with `landingOnly: false` and `authEnabled: false`. App, API and MCP access are open. The sign-in toolbar entry and OAuth routes stay disabled independently of market access.

To restore the maintenance page, set `landingOnly: true` and deploy. This pauses public app/API/MCP routes, including their deep links. An Authorization-bearing request to the exact `/api/cron/refresh` path can still reach its separately protected Node handler.

To stop provider and model work, set `RAREBIRD_PIPELINE_ENABLED=false` and deploy, or disable project cron scheduling. The public access flag does not control background collection. The runtime has only one ten-minute cron; never restore the retired minute schedules. Preview pipelines are refused even if flags are supplied.

There is no production SQL migration step or old dataset requirement. Optional Supabase OAuth adapters remain dormant; the market runtime does not use Supabase application tables. See [activation and cost limits](VERCEL_SNAPSHOTS.md).
