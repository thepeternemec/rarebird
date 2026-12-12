# Launch pause

`deployment-mode.json` retains `landingOnly: true` and “Coming early 2027.” Marketing stays available; app/auth/API/MCP entry points remain paused and sign-in is hidden. The app source is preserved.

The new runtime has one `/api/cron/refresh` schedule every ten minutes instead of eleven schedules. Vercel's project-level cron switch remains disabled. Both `RAREBIRD_PIPELINE_ENABLED` and `RAREBIRD_SCORING_ENABLED` default to false. Preview pipelines are refused even if flags are supplied.

An Authorization-bearing request to the exact refresh path can reach the Node handler while public access stays paused. The handler verifies `CRON_SECRET`; the pipeline then checks its production environment and flags. This permits a deliberate private trial later, without exposing the app. No trial is started by the source change or deployment.

There is no production SQL migration step. No original dataset is migrated or required. The Supabase project is not paused/deleted by this implementation; its application database is unused by the financial runtime. OAuth code remains optional and dormant, without SQL user/key/credit writes.

See [activation and cost limits](VERCEL_SNAPSHOTS.md). A future public launch must be an explicit operator decision, separate from testing this branch.
