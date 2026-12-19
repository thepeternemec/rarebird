# Public access

The app, API and MCP are available without signing in. The build contains no Supabase SDK, OAuth handlers or account provisioning. Stored market evidence uses [Vercel snapshots](VERCEL_SNAPSHOTS.md).

During public operation, legacy visits to `/account` and `/sign-in` redirect to `/app/stocks` without forwarding query parameters. The old session and callback URLs return a non-cacheable `503 authentication_disabled` response. They do not exchange authorization codes or refresh cookies.

Disconnecting the previous Supabase integration leaves its project and any earlier account records intact. Reintroducing sign-in would require a new implementation and deployment.
