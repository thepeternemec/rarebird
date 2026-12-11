# Landing-only operation

Rarebird's application is temporarily paused while its next architecture and version are developed. `deployment-mode.json` commits this deployment as `landingOnly: true`.

Public app and agent entry points show “Coming early 2027.” Sign-in and account links are hidden from desktop and mobile navigation. API/MCP document visits show the same page; programmatic requests retain HTTP 503 with the launch message. App code, data and authentication remain intact for the future version.

The public website remains available. Middleware serves a noindex paused page for app deep links and private/account routes, and a 503 JSON response for API, MCP, cron and POST/server-action requests. It exits before auth refresh or backend handlers. The homepage does not mount its live attention preview or account-session navigation.

Only this explicit landing-only build skips production database migration: it cannot serve application traffic. Normal deployments still require the existing production migration to succeed. Project-level Vercel cron jobs are separately disabled and must remain disabled after website deployment.

To reopen the application, obtain the operator's instruction, resolve database connectivity, change `landingOnly` to `false`, build and run the normal app checks and production migration, then deploy. Review worker schedules and capacity before explicitly enabling cron jobs. Do not automatically resume collection or scoring when changing the website.
