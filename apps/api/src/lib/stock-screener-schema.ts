/** Applied by the authorized worker only. Public reads never initialize storage. */
export const STOCK_SCREENER_SCHEMA = `
create table if not exists public.rarebird_stock_worker (
  id text primary key, lease_token text, lease_until timestamptz,
  last_scan_at timestamptz, last_error text, snapshot jsonb,
  bar_version bigint not null default 0
);
do $add_column$
begin
  if not exists (select 1 from pg_attribute where attrelid='public.rarebird_stock_worker'::regclass and attname='bar_version' and not attisdropped) then
    alter table public.rarebird_stock_worker add column if not exists bar_version bigint not null default 0;
  end if;
end $add_column$;
create table if not exists public.rarebird_stock_bars (
  feed text not null, symbol text not null, started_at timestamptz not null,
  observed_at timestamptz not null, bar jsonb not null,
  primary key(feed,symbol,started_at)
);
create table if not exists public.rarebird_stock_alerts (
  id text primary key, policy text not null, feed text not null, symbol text not null,
  created_at timestamptz not null, closed_at timestamptz, next_due_at timestamptz, record jsonb not null
);
do $ensure_index$
begin
  if to_regclass('public.rarebird_stock_open_idx') is null then
    create unique index if not exists rarebird_stock_open_idx on public.rarebird_stock_alerts(policy,feed,symbol) where closed_at is null;
  end if;
end $ensure_index$;
do $ensure_index$
begin
  if to_regclass('public.rarebird_stock_recent_idx') is null then
    create index if not exists rarebird_stock_recent_idx on public.rarebird_stock_alerts(policy,feed,created_at desc);
  end if;
end $ensure_index$;
do $ensure_index$
begin
  if to_regclass('public.rarebird_stock_due_idx') is null then
    create index if not exists rarebird_stock_due_idx on public.rarebird_stock_alerts(next_due_at) where next_due_at is not null;
  end if;
end $ensure_index$;
create table if not exists public.rarebird_stock_events (
  sequence bigserial primary key, id text not null unique,
  alert_id text not null, version integer not null, policy text not null, feed text not null,
  recorded_at timestamptz not null, payload jsonb not null, unique(alert_id,version)
);
do $ensure_index$
begin
  if to_regclass('public.rarebird_stock_events_replay_idx') is null then
    create index if not exists rarebird_stock_events_replay_idx on public.rarebird_stock_events(policy,feed,sequence);
  end if;
end $ensure_index$;
create table if not exists public.rarebird_stock_outbox (
  event_id text primary key references public.rarebird_stock_events(id) on delete cascade,
  destination_hash text not null, status text not null default 'pending' check(status in ('pending','delivered','failed','skipped')),
  attempts integer not null default 0, next_attempt_at timestamptz not null,
  lease_token text, lease_until timestamptz, delivered_at timestamptz
);
do $ensure_index$
begin
  if to_regclass('public.rarebird_stock_delivery_idx') is null then
    create index if not exists rarebird_stock_delivery_idx on public.rarebird_stock_outbox(next_attempt_at) where status='pending';
  end if;
end $ensure_index$;
`;
