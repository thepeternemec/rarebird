# Authentication status

Public sign-in is hidden while Rarebird is paused. The Google, Apple and X OAuth adapters remain available in source as an optional future Supabase Auth integration. They use remote user verification and the existing safe callback/return-path rules.

The snapshot runtime has no SQL profile provisioning, API-key issuance, trial-credit ledger, Marketplace account writes or active billing. The account page can display an already verified OAuth identity without an application-table write. Public agent reads do not need an account key. Stripe integration is future work.

No existing Supabase Auth project or user data is deleted by this change. The financial intelligence runtime is independent of OAuth and needs only Vercel storage plus configured source/model providers. See [architecture](VERCEL_SNAPSHOTS.md).
