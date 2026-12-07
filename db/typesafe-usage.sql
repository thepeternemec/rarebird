-- Additive and transaction-safe. No provider calls, spend limits, or pre-tracking history.
create table if not exists public.typesafe_usage_tracking (
  singleton boolean primary key default true check (singleton),
  started_at timestamptz not null default now()
);
insert into public.typesafe_usage_tracking (singleton) values (true) on conflict (singleton) do nothing;
comment on column public.typesafe_usage_tracking.started_at is
  'Coverage starts at the initial ledger migration, not before. The first UTC day may be partial. Never reset on migration reruns.';

create table if not exists public.typesafe_usage_attempts (
  attempt_id uuid primary key,
  scope text not null check (scope in ('manual', 'events')),
  started_at timestamptz not null default now(),
  completed_at timestamptz,
  status text not null default 'pending' check (status in ('pending', 'succeeded', 'failed')),
  response_model text check (length(response_model) between 1 and 200),
  input_tokens bigint check (input_tokens between 0 and 9007199254740991),
  output_tokens bigint check (output_tokens between 0 and 9007199254740991),
  input_usd_per_million numeric check (input_usd_per_million >= 0),
  output_usd_per_million numeric check (output_usd_per_million >= 0),
  pricing_source text,
  pricing_checked_at date,
  estimated_cost_usd numeric check (estimated_cost_usd >= 0),
  failure_code text check (failure_code in ('typesafe_unavailable', 'typesafe_rate_limited', 'typesafe_provider_error', 'typesafe_invalid_response')),
  check ((status = 'pending' and completed_at is null) or (status <> 'pending' and completed_at is not null)),
  check ((status = 'succeeded' and response_model is not null and input_tokens is not null and output_tokens is not null and failure_code is null)
    or (status <> 'succeeded' and response_model is null and input_tokens is null and output_tokens is null)),
  check ((estimated_cost_usd is null and input_usd_per_million is null and output_usd_per_million is null and pricing_source is null and pricing_checked_at is null)
    or (status = 'succeeded' and estimated_cost_usd is not null and input_usd_per_million is not null
      and output_usd_per_million is not null and pricing_source is not null and pricing_checked_at is not null))
);
-- Raw timestamp range enables a bounded index scan before grouping into UTC days.
do $ensure_index$
begin
  if to_regclass('public.typesafe_usage_attempts_started_at_idx') is null then
    create index if not exists typesafe_usage_attempts_started_at_idx on public.typesafe_usage_attempts (started_at);
  end if;
end $ensure_index$;
do $ensure_index$
begin
  if to_regclass('public.typesafe_usage_attempts_scope_started_at_idx') is null then
    create index if not exists typesafe_usage_attempts_scope_started_at_idx on public.typesafe_usage_attempts (scope, started_at);
  end if;
end $ensure_index$;
comment on table public.typesafe_usage_attempts is
  'One committed pending row BEFORE each application provider attempt; cache hits excluded. Pending/crashed/failed/invalid calls have unknown charge. No credentials, request state, answers, or provider error bodies.';
comment on column public.typesafe_usage_attempts.estimated_cost_usd is
  'Frozen documented price times measured returned token counts, NOT actual invoiced dollars. NULL is unknown, including all failed/pending calls and unrecognized response models. Daily sums are known priced subtotals only.';

-- Public source evidence and semantic questions only. Never HTTP headers or credentials.
-- Separate from accounting so historical accounting does not imply payload capture.
create table if not exists public.typesafe_request_data (
  attempt_id uuid primary key references public.typesafe_usage_attempts(attempt_id) on delete cascade,
  group_id text,
  request_hash text not null,
  asset_ids text[] not null default '{}',
  input jsonb not null,
  output jsonb,
  provider_request_id text,
  check (jsonb_typeof(input) = 'object'),
  check (output is null or jsonb_typeof(output) = 'object')
);
do $ensure_index$
begin
  if to_regclass('public.typesafe_request_data_group_idx') is null then
    create index if not exists typesafe_request_data_group_idx on public.typesafe_request_data(group_id);
  end if;
end $ensure_index$;
do $ensure_index$
begin
  if to_regclass('public.typesafe_request_data_assets_idx') is null then
    create index if not exists typesafe_request_data_assets_idx on public.typesafe_request_data using gin(asset_ids);
  end if;
end $ensure_index$;
comment on table public.typesafe_request_data is
  'Exact application JSON input and validated JSON output for public-news TypeSafe calls after capture was deployed. No authorization headers, secrets, or provider error bodies. Prior payloads are not reconstructed.';
