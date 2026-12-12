> Historical PostgreSQL implementation. This playbook does not configure the current runtime. See [Vercel snapshots](VERCEL_SNAPSHOTS.md) and do not start its retired workers or migrations.

# Share discoveries

People can share a saved TypeSafe assessment from market-attention cards and finding details, or share the current asset view from a stock/crypto window. Share supports X and Telegram composers, copy text for Discord/chat, copy link and native device sharing where supported. Rarebird never posts on a user's behalf. An optional personal perspective stays in the outgoing message, separately labeled; it is not stored by Rarebird.

A discovery link opens `/discoveries/<id>` with the original plain-language finding, assessment/expiry clocks, why-now, invalidation, market scope and reporting coverage. Supporting sources, original Jev scores and provenance are available on demand. A saved assessment is not a forecast or a live quote. Readers can open the exact stock/crypto identity in the current app. Preview cards use the original timestamp and say “saved assessment”.

## Storage and trust

Website-only `POST /api/shares` accepts only `beat_id`, `assessment_id`, and `evaluated_at`, checks same-origin JSON, a 1 KB request cap and an additional fail-closed 10/minute hashed-address rate limit. The canonical reader supplies the saved assessment; clients cannot upload claims, scores or sources. A changed/expired selection returns 409 and asks for a refresh. Reads do not call Jev, collect feeds or write view counters. The five advertised MCP/REST capabilities stay unchanged.

The snapshot's content hash is its id. Repeated shares of the same original assessment reuse it; time-decayed display priority is excluded. Inserts use `ON CONFLICT DO NOTHING`, never update old snapshots or extend retention. Records are capped at 48 KB before JSONB storage. The private `rarebird_discovery_shares` table has RLS enabled and grants revoked from browser roles by the normal production migration. No user identity, note or share destination is saved.

Snapshots become unavailable seven days after the **original assessment**, even before hourly cleanup has physically deleted them. Existing seven-day cleanup prunes the table through its assessment-time index. Invalid/expired links show a 404 with links to current feeds. Public pages use `noindex,follow`; they are not added to the sitemap. Server reads cache for 60 seconds with a separate retention-time check; no new polling is introduced.

The schema is applied by the existing atomic production migration before promotion. Local verification uses a disposable database, never production fixtures. X and Telegram links open an editable composer; Discord uses copy/paste rather than an invented share API.
