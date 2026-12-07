-- App account_id is stable across sessions and future Stripe subscriptions.
-- Map only verified Supabase UUIDs, never merge accounts by email. This is an
-- application-owned table, protected by private-access.sql, not a public profile.
-- No auth.users FK: the same schema also supports plain PostgreSQL in CI.
do $add_column$
begin
  if not exists (select 1 from pg_attribute where attrelid='public.accounts'::regclass and attname='supabase_user_id' and not attisdropped) then
    alter table public.accounts add column if not exists supabase_user_id uuid unique;
  end if;
end $add_column$;
do $add_column$
begin
  if not exists (select 1 from pg_attribute where attrelid='public.accounts'::regclass and attname='stripe_customer_id' and not attisdropped) then
    alter table public.accounts add column if not exists stripe_customer_id text unique;
  end if;
end $add_column$;
comment on column public.accounts.supabase_user_id is 'Verified Supabase Auth user ID; server-only account mapping';
comment on column public.accounts.stripe_customer_id is 'Reserved for server-verified Stripe customer mapping; no paid entitlement is enabled';
