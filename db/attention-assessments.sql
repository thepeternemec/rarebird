-- Latest shared asset assessment and bounded background-worker state.
-- Full paid inputs/outputs remain in the existing immutable TypeSafe usage ledger.
create table if not exists public.attention_assessment_state (
  singleton boolean primary key default true check(singleton),
  lease_token text, lease_until timestamptz, status text not null default 'idle',
  last_run_at timestamptz, last_success_at timestamptz, coverage jsonb not null default '{}'::jsonb
);
insert into public.attention_assessment_state(singleton) values(true) on conflict do nothing;
create table if not exists public.attention_assessments (
  beat_id text primary key, asset text not null check(asset in ('equity','crypto')),
  input_hash text not null, attempted_at timestamptz not null,
  attempt_status text not null check(attempt_status in ('running','succeeded','failed','excluded')),
  evaluated_at timestamptz, expires_at timestamptz, attention_score double precision,
  record jsonb,
  check(attention_score is null or attention_score between 0 and 100)
);
do $ensure_index$
begin
  if to_regclass('public.attention_assessments_current_rank') is null then
    create index if not exists attention_assessments_current_rank on public.attention_assessments(asset,expires_at,attention_score desc);
  end if;
end $ensure_index$;
