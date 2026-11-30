## What this changes

<!-- One or two sentences. Link the issue if there is one. -->

## The rule that matters here

**Never let the site or the docs claim more than the code does.** If you ship a
capability, update `README.md`, `docs/FEEDS.md`, `docs/STATUS.md` and the relevant
site pages under `apps/web/app/(site)/docs/` in the same PR to describe its actual behavior.

## Checklist

- [ ] `npm test` passes
- [ ] `npm run build` and `npm test` pass
- [ ] If this changes the SQL, `db/schema.sql` was updated and `npm run db:setup` still applies
- [ ] If this changes a wire shape, `packages/contracts` was updated, not just the handler
- [ ] If this changes what is shipped, the status tables above were updated
- [ ] No article bodies were added anywhere, at any price
