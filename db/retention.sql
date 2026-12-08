-- Seven-day rolling history. Only the server database owner can run cleanup.
-- Originals remain immutable during their retention lifetime. Expired evidence
-- is deleted as a graph, never by disabling triggers or leaving dangling FKs.
create or replace function public.event_flow_immutable() returns trigger
language plpgsql set search_path to '' as $$
begin
  if tg_op='DELETE' and current_setting('rarebird.retention',true)='on'
    and old.captured_at < now()-interval '7 days' then return old; end if;
  raise exception 'Event-flow originals and completed judgments are immutable';
end $$;
create or replace function public.event_flow_score_immutable() returns trigger
language plpgsql set search_path to '' as $$
begin
  if tg_op='DELETE' and current_setting('rarebird.retention',true)='on'
    and (old.created_at < now()-interval '7 days' or exists (
      select 1 from public.event_flow_reports r
      where r.report_id in (old.left_report_id,old.right_report_id)
        and r.captured_at < now()-interval '7 days')) then return old; end if;
  if old.status in ('scored','failed') then raise exception 'Completed event-flow judgments are immutable'; end if;
  return new;
end $$;
do $ensure_index$
begin
  if to_regclass('public.event_flow_reports_retention_idx') is null then
    create index if not exists event_flow_reports_retention_idx on public.event_flow_reports(captured_at);
  end if;
end $ensure_index$;

do $ensure_index$
begin
  if to_regclass('public.rarebird_stock_bars_retention_idx') is null then
    create index if not exists rarebird_stock_bars_retention_idx on public.rarebird_stock_bars(started_at);
  end if;
end $ensure_index$;
do $ensure_index$
begin
  if to_regclass('public.rarebird_stock_events_retention_idx') is null then
    create index if not exists rarebird_stock_events_retention_idx on public.rarebird_stock_events(recorded_at);
  end if;
end $ensure_index$;
do $ensure_index$
begin
  if to_regclass('public.attention_event_journal_retention_idx') is null then
    create index if not exists attention_event_journal_retention_idx on public.attention_event_journal(first_assessed_at);
  end if;
end $ensure_index$;
do $ensure_index$
begin
  if to_regclass('public.usage_ledger_retention_idx') is null then
    create index if not exists usage_ledger_retention_idx on public.usage_ledger(created_at);
  end if;
end $ensure_index$;

create or replace function public.rarebird_prune_history(p_limit integer default 1000)
returns jsonb language plpgsql security invoker set search_path to '' as $retention$
declare
  cutoff timestamptz := now()-interval '7 days';
  batch integer := greatest(1,least(coalesce(p_limit,1000),5000));
  removed integer; counts jsonb := '{}'::jsonb; more boolean := false;
  old_reports text[]; old_events text[]; legacy_events text[]; item record; graph_busy boolean;
begin
  if not pg_try_advisory_xact_lock(hashtext('rarebird:retention')) then
    return jsonb_build_object('complete',false,'busy',true,'retention_days',7,'counts',counts);
  end if;
  -- The scorer uses the same singleton row for its lease. Do not remove any
  -- source/paid-job graph while a provider request or reconciliation is active.
  select coalesce(lease_until>now(),false) into graph_busy
    from public.event_flow_state where singleton for update;
  if not coalesce(graph_busy,false) then
    select array_agg(report_id) into old_reports from (
      select report_id from public.event_flow_reports where captured_at<cutoff
      order by captured_at,report_id limit batch
    ) expired;
    if cardinality(old_reports)>0 then
      more := cardinality(old_reports)=batch;
      select array_agg(event_id) into old_events from public.event_flow_events where anchor_report_id=any(old_reports);
      perform set_config('rarebird.retention','on',true);
      delete from public.event_flow_jobs where left_report_id=any(old_reports) or right_report_id=any(old_reports);
      get diagnostics removed=row_count; counts:=counts||jsonb_build_object('event_flow_jobs',removed);
      delete from public.event_flow_members where report_id=any(old_reports) or event_id=any(old_events);
      get diagnostics removed=row_count; counts:=counts||jsonb_build_object('event_flow_members',removed);
      delete from public.event_flow_events where event_id=any(old_events);
      get diagnostics removed=row_count; counts:=counts||jsonb_build_object('event_flow_events',removed);
      delete from public.event_flow_reports where report_id=any(old_reports);
      get diagnostics removed=row_count; counts:=counts||jsonb_build_object('event_flow_reports',removed);
      perform set_config('rarebird.retention','off',true);
      -- Recent originals whose expired anchor was removed keep their mapping
      -- judgments. Normal materialization regroups them without a paid rescore.
    end if;
  else more:=true;
  end if;

  -- Legacy event memory has child revisions and alerts. Its current snapshots
  -- remain usable; expired parent graphs are removed in FK order.
  select array_agg(id) into legacy_events from (
    select id from public.newsbeat_intelligence_events where evidence_updated_at<cutoff order by id limit batch
  ) expired;
  delete from public.newsbeat_intelligence_revisions where event_id=any(legacy_events);
  delete from public.newsbeat_signal_alerts where event_id=any(legacy_events);
  delete from public.newsbeat_intelligence_events where id=any(legacy_events);
  get diagnostics removed=row_count;
  counts:=counts||jsonb_build_object('newsbeat_intelligence_events',removed); more:=more or removed=batch;

  for item in select * from (values
    ('news_articles','published_at'),
    ('event_flow_priority_sources','captured_at'),('event_flow_requests','reserved_at'),('event_flow_budget','day'),
    ('typesafe_usage_attempts','started_at'),
    ('rarebird_discovery_shares','assessed_at'),
    ('attention_event_journal','first_assessed_at'),('attention_assessments','attempted_at'),
    ('newsbeat_intelligence_revisions','recorded_at'),('newsbeat_signal_alerts','triggered_at'),
    ('newsbeat_market_bars','started_at'),('newsbeat_market_sources','last_attempt_at'),
    ('newsbeat_quant_contexts','computed_at'),('newsbeat_quant_evaluations','decision_at'),
    ('newsbeat_quant_alerts','triggered_at'),('newsbeat_market_anomalies','opened_at'),
    ('rarebird_stock_bars','started_at'),('rarebird_stock_events','recorded_at'),('rarebird_stock_alerts','created_at'),
    ('newsbeat_discovery_observations','recorded_at'),('newsbeat_operation_checks','checked_at'),
    ('newsbeat_telegram_deliveries','claimed_at'),('newsbeat_fast_collection','requested_at'),
    ('newsbeat_official_evidence','last_attempt_at'),('api_usage','window_start')
  ) tables(table_name,time_column)
  loop
    execute format('delete from public.%I where ctid in (select ctid from public.%I where %I < $1 limit $2)',
      item.table_name,item.table_name,item.time_column) using cutoff,batch;
    get diagnostics removed=row_count;
    counts:=counts||jsonb_build_object(item.table_name,removed); more:=more or removed=batch;
  end loop;
  -- The trial-start marker is durable account state. Deleting it would
  -- silently make an expired trial eligible again after the seven-day purge.
  delete from public.usage_ledger where ctid in (
    select ctid from public.usage_ledger
    where created_at < cutoff and route <> '__trial_start__' limit batch);
  get diagnostics removed=row_count;
  counts:=counts||jsonb_build_object('usage_ledger',removed); more:=more or removed=batch;
  -- Payloads cascade from typesafe_usage_attempts; delivery outboxes cascade
  -- from stock events. Account identities, credentials, balances, payment
  -- records, bounded singleton state and ingestion cursors are not history.
  return jsonb_build_object('retention_days',7,'cutoff',cutoff,'complete',not more,
    'event_graph_busy',coalesce(graph_busy,false),'counts',counts);
end
$retention$;
revoke all on function public.rarebird_prune_history(integer) from public;
do $$ declare api_role text; begin
  for api_role in select rolname from pg_roles where rolname in ('anon','authenticated') loop
    execute format('revoke all on function public.rarebird_prune_history(integer) from %I',api_role);
  end loop;
end $$;
