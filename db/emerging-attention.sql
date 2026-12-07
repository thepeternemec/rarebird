-- Prospective bounded research log. Never reconstruct a pre-deployment detection clock.
-- This journal is deliberately separate from immutable event originals and paid usage.
create table if not exists public.attention_event_tracking (
  singleton boolean primary key default true check(singleton),
  started_at timestamptz not null default now()
);
insert into public.attention_event_tracking(singleton) values(true) on conflict do nothing;
create table if not exists public.attention_event_journal (
  id text primary key,
  beat_id text not null,
  asset text not null check(asset in ('equity','crypto')),
  event_key text not null,
  revision integer not null default 1 check(revision>0),
  content_hash text not null,
  first_assessed_at timestamptz not null,
  updated_at timestamptz not null,
  qualifying boolean not null, -- ever qualified; later rejection never relabels the qualified cohort
  baseline_score double precision,
  baseline_rank integer,
  emerging_rank integer,
  next_due_at timestamptz,
  record jsonb not null check(jsonb_typeof(record)='object' and octet_length(record::text)<=16384),
  unique(beat_id,event_key)
);
do $ensure_index$
begin
  if to_regclass('public.attention_event_journal_recent_idx') is null then
    create index if not exists attention_event_journal_recent_idx on public.attention_event_journal(updated_at desc,id);
  end if;
end $ensure_index$;
do $ensure_index$
begin
  if to_regclass('public.attention_event_journal_beat_idx') is null then
    create index if not exists attention_event_journal_beat_idx on public.attention_event_journal(beat_id,updated_at desc);
  end if;
end $ensure_index$;
do $ensure_index$
begin
  if to_regclass('public.attention_event_journal_due_idx') is null then
    create index if not exists attention_event_journal_due_idx on public.attention_event_journal(next_due_at) where next_due_at is not null;
  end if;
end $ensure_index$;
-- The authenticated attention worker keeps <=10000 rows, removes entries after 7 days,
-- inserts <=8 rows/run and processes <=32 due event rows/run (initial and first-qualified
-- outcomes have separate frozen clocks/references). No archive is created.
