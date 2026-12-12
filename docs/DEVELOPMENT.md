# Development

Node.js 22+, npm workspaces. No database, Docker service, migrations or paid provider calls are required to build and test.

```sh
npm ci
npm run check
npm run dev
```

`packages/contracts` holds catalog identities, Zod contracts and pure evidence policies. `apps/api` contains bounded collectors, Jev validation, Blob coordination and the five read capabilities. `apps/web` contains the existing stock/crypto workspace and marketing site. The retired SQL package and continuous worker are removed.

Optional settings are in `.env.example`; copy it to `apps/web/.env.local` for local Next.js development. Keep both pipeline switches false. Development and preview cannot start the production scheduler. System tests inject a fake object store and offline provider transport, never production credentials.

Public access stays paused through `deployment-mode.json`. For local workspace design testing only, temporarily set `landingOnly` false, rebuild and use Playwright's local fixtures. Restore the paused file before committing. `playwright.config.ts` refuses production URLs; the normal committed configuration selects the maintenance desktop/mobile matrix. Do not start background services or enable live cron to run tests.

Read [VERCEL_SNAPSHOTS.md](VERCEL_SNAPSHOTS.md) before configuring Blob or running an operator-controlled trial. No original dataset is required or migrated.
