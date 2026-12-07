-- Event flow is additive. Apply with db/migrate.mjs after schema.sql.
-- No source or score is deleted/replaced. Failed/ambiguous paid jobs are terminal:
-- an operator must explicitly investigate before any retry implementation is enabled.
-- Exact-source cross-topic hints must not scan the entire retained news table per report.
do $ensure_index$
begin
  if to_regclass('public.news_articles_event_url_idx') is null then
    create index if not exists news_articles_event_url_idx on public.news_articles(url);
  end if;
end $ensure_index$;
create table if not exists public.event_flow_reports (
  report_id text primary key, source_news_id bigint not null unique,
  title text not null, url text not null, source text not null,
  provider_uri text not null, published_at timestamptz, first_seen_at timestamptz not null,
  captured_at timestamptz not null default now()
);
create table if not exists public.event_flow_events (
  sequence bigint generated always as identity unique,
  event_id text primary key, anchor_report_id text not null unique references public.event_flow_reports(report_id),
  version integer not null default 1, first_recorded_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create table if not exists public.event_flow_members (
  report_id text primary key references public.event_flow_reports(report_id),
  event_id text not null references public.event_flow_events(event_id),
  added_at timestamptz not null default now()
);
do $ensure_index$
begin
  if to_regclass('public.event_flow_members_event') is null then
    create index if not exists event_flow_members_event on public.event_flow_members(event_id);
  end if;
end $ensure_index$;
create table if not exists public.event_flow_jobs (
  job_id text primary key, kind text not null check(kind in ('mapping','pair')),
  left_report_id text not null references public.event_flow_reports(report_id),
  right_report_id text references public.event_flow_reports(report_id), beat_id text,
  status text not null default 'pending' check(status in ('pending','running','scored','failed')),
  p1 double precision check(p1 between 0 and 1), p2 double precision check(p2 between 0 and 1),
  model text, request_hash text, request_id text, market jsonb,
  created_at timestamptz not null default now(), scored_at timestamptz,
  run_token text, error_code text,
  check((kind='mapping' and beat_id is not null and right_report_id is null) or
        (kind='pair' and beat_id is null and right_report_id is not null and left_report_id < right_report_id)),
  check((status='scored' and p1 is not null and p2 is not null and scored_at is not null and model is not null and request_hash is not null) or
        (status<>'scored' and p1 is null and p2 is null))
);
do $add_column$
begin
  if not exists (select 1 from pg_attribute where attrelid='public.event_flow_jobs'::regclass and attname='novelty_probability' and not attisdropped) then
    alter table public.event_flow_jobs add column if not exists novelty_probability double precision check (novelty_probability between 0 and 1);
  end if;
end $add_column$;
do $add_column$
begin
  if not exists (select 1 from pg_attribute where attrelid='public.event_flow_jobs'::regclass and attname='materiality_probability' and not attisdropped) then
    alter table public.event_flow_jobs add column if not exists materiality_probability double precision check (materiality_probability between 0 and 1);
  end if;
end $add_column$;
do $ensure_index$
begin
  if to_regclass('public.event_flow_jobs_pending') is null then
    create index if not exists event_flow_jobs_pending on public.event_flow_jobs(created_at,job_id) where status='pending';
  end if;
end $ensure_index$;
do $ensure_index$
begin
  if to_regclass('public.event_flow_jobs_left') is null then
    create index if not exists event_flow_jobs_left on public.event_flow_jobs(left_report_id);
  end if;
end $ensure_index$;
do $ensure_index$
begin
  if to_regclass('public.event_flow_jobs_right') is null then
    create index if not exists event_flow_jobs_right on public.event_flow_jobs(right_report_id) where right_report_id is not null;
  end if;
end $ensure_index$;
create table if not exists public.event_flow_state (
  singleton boolean primary key default true check(singleton),
  source_cursor bigint not null default 0, lease_token text, lease_until timestamptz,
  last_run_at timestamptz, last_success_at timestamptz, last_reserved_at timestamptz,
  status text not null default 'idle', reason text
);
do $add_column$
begin
  if not exists (select 1 from pg_attribute where attrelid='public.event_flow_state'::regclass and attname='priority_source_cursor' and not attisdropped) then
    alter table public.event_flow_state add column if not exists priority_source_cursor bigint not null default 0;
  end if;
end $add_column$;
-- Sampled raw source IDs survive feed retention; do not cascade or clear this ledger.
-- A sample records retrieval, not accepted asset identity or a completed paid judgment.
create table if not exists public.event_flow_priority_sources (
  source_news_id bigint primary key, beat_id text not null,
  captured_at timestamptz not null default now()
);
do $ensure_index$
begin
  if to_regclass('public.event_flow_priority_sources_beat_captured_idx') is null then
    create index if not exists event_flow_priority_sources_beat_captured_idx
  on public.event_flow_priority_sources(beat_id, captured_at);
  end if;
end $ensure_index$;
insert into public.event_flow_state(singleton) values(true) on conflict do nothing;
create table if not exists public.event_flow_budget (
  day date primary key, questions_reserved integer not null default 0,
  requests_reserved integer not null default 0, usd_reserved numeric(14,6) not null default 0,
  last_reserved_at timestamptz
);
create table if not exists public.event_flow_requests (
  run_token text primary key, model text not null, request_hash text not null,
  questions integer not null, usd_reserved numeric(14,6) not null,
  reserved_at timestamptz not null default now(), completed_at timestamptz,
  input_tokens integer, output_tokens integer, status text not null default 'reserved'
);
-- Originals survive feed retention and cannot be mutated, including by source revisions.
create or replace function public.event_flow_immutable() returns trigger language plpgsql as $$
begin raise exception 'Event-flow originals and completed judgments are immutable'; end $$;
-- Replacing the function updates existing triggers without locking their table.
do $immutable_trigger$
begin
  if not exists (select 1 from pg_trigger where tgrelid='public.event_flow_reports'::regclass and tgname='event_flow_reports_immutable' and not tgisinternal) then
    create trigger event_flow_reports_immutable before update or delete on public.event_flow_reports
  for each row execute function public.event_flow_immutable();
  end if;
end $immutable_trigger$;
create or replace function public.event_flow_score_immutable() returns trigger language plpgsql as $$
begin
  if old.status in ('scored','failed') then raise exception 'Completed event-flow judgments are immutable'; end if;
  return new;
end $$;
-- Replacing the function updates existing triggers without locking their table.
do $immutable_trigger$
begin
  if not exists (select 1 from pg_trigger where tgrelid='public.event_flow_jobs'::regclass and tgname='event_flow_jobs_immutable' and not tgisinternal) then
    create trigger event_flow_jobs_immutable before update or delete on public.event_flow_jobs
  for each row execute function public.event_flow_score_immutable();
  end if;
end $immutable_trigger$;
do $ensure_index$
begin
  if to_regclass('public.event_flow_jobs_run_token_idx') is null then
    create index if not exists event_flow_jobs_run_token_idx on public.event_flow_jobs(run_token);
  end if;
end $ensure_index$;
-- Publication-window attention reads must not depend on event creation/pagination.
do $ensure_index$
begin
  if to_regclass('public.event_flow_reports_published_idx') is null then
    create index if not exists event_flow_reports_published_idx on public.event_flow_reports(published_at, report_id);
  end if;
end $ensure_index$;

-- Semantic valence for new calls only; retained completed judgments are never rescored.
do $add_column$
begin
  if not exists (select 1 from pg_attribute where attrelid='public.event_flow_jobs'::regclass and attname='positive_development_probability' and not attisdropped) then
    alter table public.event_flow_jobs add column if not exists positive_development_probability double precision check (positive_development_probability between 0 and 1);
  end if;
end $add_column$;
do $add_column$
begin
  if not exists (select 1 from pg_attribute where attrelid='public.event_flow_jobs'::regclass and attname='negative_development_probability' and not attisdropped) then
    alter table public.event_flow_jobs add column if not exists negative_development_probability double precision check (negative_development_probability between 0 and 1);
  end if;
end $add_column$;

-- Exact-asset MCP evidence reads should not scan pair jobs or the full retained catalog.
do $ensure_index$
begin
  if to_regclass('public.event_flow_jobs_mapping_beat_scored_idx') is null then
    create index if not exists event_flow_jobs_mapping_beat_scored_idx
  on public.event_flow_jobs(beat_id, scored_at, left_report_id) where kind='mapping';
  end if;
end $ensure_index$;
