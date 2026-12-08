-- Only explicit sharing writes a frozen public assessment. No views, user notes or tracking.
create table if not exists public.rarebird_discovery_shares (
  id text primary key check (id ~ '^[0-9a-f]{32}$'),
  assessed_at timestamptz not null,
  created_at timestamptz not null default now(),
  record jsonb not null check (jsonb_typeof(record)='object' and octet_length(record::text)<=65536)
);
do $ensure_index$
begin
  if to_regclass('public.rarebird_discovery_shares_retention_idx') is null then
    create index rarebird_discovery_shares_retention_idx on public.rarebird_discovery_shares(assessed_at);
  end if;
end $ensure_index$;
-- RLS and browser-role revocation are applied by private-access.sql in this transaction.
