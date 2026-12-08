-- Disposable test fixture. The caller must wrap this file in a rollback transaction.
do $test$
declare result jsonb; old_attempt uuid := gen_random_uuid(); account uuid := gen_random_uuid();
begin
  update public.event_flow_state set lease_token=null,lease_until=null where singleton;
  insert into public.news_articles(beat_id,provider_uri,title,excerpt,url,source,published_at)
    values('__retention_check__','test','Expired news','','https://example.invalid/retention-old','Test',now()-interval '8 days'),
    ('__retention_check__','test','Current news','','https://example.invalid/retention-new','Test',now()-interval '6 days');
  insert into public.event_flow_reports(report_id,source_news_id,title,url,source,provider_uri,first_seen_at,captured_at)
    values('__retention_old__',-8001,'Old report','https://example.invalid/old','Test','test',now()-interval '8 days',now()-interval '8 days'),
    ('__retention_young__',-8002,'Young report','https://example.invalid/young','Test','test',now(),now());
  insert into public.event_flow_jobs(job_id,kind,left_report_id,beat_id,status,p1,p2,model,request_hash,scored_at,created_at)
    values('__retention_old_job__','mapping','__retention_old__','test','scored',.9,.9,'test','test',now()-interval '8 days',now()-interval '8 days'),
    ('__retention_young_job__','mapping','__retention_young__','test','scored',.9,.9,'test','test',now(),now());
  insert into public.event_flow_jobs(job_id,kind,left_report_id,right_report_id,status,p1,p2,model,request_hash,scored_at)
    values('__retention_pair__','pair','__retention_old__','__retention_young__','scored',.9,.9,'test','test',now());
  insert into public.event_flow_events(event_id,anchor_report_id) values('__retention_event__','__retention_old__');
  insert into public.event_flow_members(report_id,event_id) values('__retention_old__','__retention_event__'),('__retention_young__','__retention_event__');
  insert into public.typesafe_usage_attempts(attempt_id,scope,started_at,completed_at,status,failure_code)
    values(old_attempt,'events',now()-interval '8 days',now()-interval '8 days','failed','typesafe_provider_error');
  insert into public.typesafe_request_data(attempt_id,request_hash,input) values(old_attempt,'test','{}');
  insert into public.accounts(account_id,created_at) values(account,now()-interval '8 days');
  insert into public.account_balance(account_id,credits_micro) values(account,12345);

  insert into public.usage_ledger(account_id,route,cost_micro,credits_after,created_at)
    values(account,'__trial_start__',0,12345,now()-interval '8 days'),
          (account,'/v2/news',0,12345,now()-interval '8 days');

  insert into public.rarebird_discovery_shares(id,assessed_at,record) values
    (repeat('1',32),now()-interval '8 days','{}'),(repeat('2',32),now(),'{}');

  -- A live scoring lease protects its graph, without preventing other cleanup.
  update public.event_flow_state set lease_until=now()+interval '1 minute' where singleton;
  result:=public.rarebird_prune_history(1000);
  if exists(select 1 from public.rarebird_discovery_shares where id=repeat('1',32))
    or not exists(select 1 from public.rarebird_discovery_shares where id=repeat('2',32)) then
    raise exception 'shared findings must retain by original assessment time'; end if;

  if not (result->>'event_graph_busy')::boolean or not exists(select 1 from public.event_flow_reports where report_id='__retention_old__') then
    raise exception 'retention did not respect scoring lease'; end if;
  update public.event_flow_state set lease_until=null where singleton;
  result:=public.rarebird_prune_history(1000);
  if exists(select 1 from public.event_flow_reports where report_id='__retention_old__')
    or exists(select 1 from public.event_flow_jobs where job_id in ('__retention_old_job__','__retention_pair__'))
    or exists(select 1 from public.event_flow_events where event_id='__retention_event__')
    or exists(select 1 from public.typesafe_request_data where attempt_id=old_attempt)
    or exists(select 1 from public.news_articles where url='https://example.invalid/retention-old')
    or exists(select 1 from public.usage_ledger where account_id=account and route='/v2/news') then
    raise exception 'expired history or dependent payload survived'; end if;
  if not exists(select 1 from public.news_articles where url='https://example.invalid/retention-new')
    or not exists(select 1 from public.event_flow_jobs where job_id='__retention_young_job__')
    or not exists(select 1 from public.event_flow_reports where report_id='__retention_young__')
    or not exists(select 1 from public.usage_ledger where account_id=account and route='__trial_start__')
    or not exists(select 1 from public.account_balance where account_id=account and credits_micro=12345) then
    raise exception 'current evidence or account state was removed'; end if;
  begin
    delete from public.event_flow_jobs where job_id='__retention_young_job__';
    raise exception 'young judgment delete was allowed';
  exception when raise_exception then
    if sqlerrm<>'Completed event-flow judgments are immutable' then raise; end if;
  end;
  begin
    delete from public.event_flow_reports where report_id='__retention_young__';
    raise exception 'young source delete was allowed';
  exception when raise_exception then
    if sqlerrm<>'Event-flow originals and completed judgments are immutable' then raise; end if;
  end;
  if current_setting('rarebird.retention',true)='on' then raise exception 'retention bypass leaked'; end if;
  perform public.rarebird_prune_history(1000); -- idempotent rerun
  insert into public.news_articles(beat_id,provider_uri,title,excerpt,url,source,published_at)
    select '__retention_check__','test','Bounded deletion','','https://example.invalid/bounded-'||n,'Test',now()-interval '8 days' from generate_series(1,3) n;
  result:=public.rarebird_prune_history(1);
  if (result#>>'{counts,news_articles}')::integer<>1 or (result->>'complete')::boolean then
    raise exception 'cleanup batch is unbounded or incorrectly reports completion'; end if;
end
$test$;
