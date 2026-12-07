-- Rarebird serves data through its server-side REST/MCP authorization layer.
-- Supabase's browser-facing roles must not read account, worker or evidence
-- tables directly, or invoke the ingestion writer.
do $private$
declare item record; api_role text;
begin
  for item in
    select c.oid::regclass as relation,c.relrowsecurity from pg_class c
    join pg_namespace n on n.oid=c.relnamespace
    where n.nspname='public' and c.relkind in ('r','p')
      and (c.relname ~ '^(news_|newsbeat_|rarebird_|event_flow_|typesafe_|attention_)'
        or c.relname in ('accounts','account_balance','api_keys','api_usage','usage_ledger','topups'))
  loop
    if not item.relrowsecurity then
      execute format('alter table %s enable row level security', item.relation);
    end if;
    execute format('revoke all on table %s from public', item.relation);
    for api_role in select rolname from pg_roles where rolname in ('anon','authenticated')
    loop execute format('revoke all on table %s from %I', item.relation, api_role); end loop;
  end loop;

  for item in
    select p.oid::regprocedure as signature from pg_proc p
    join pg_namespace n on n.oid=p.pronamespace
    where n.nspname='public' and p.proname in
      ('append_news_articles','event_flow_immutable','event_flow_score_immutable','rarebird_prune_history')
  loop
    execute format('alter function %s set search_path to %L', item.signature, '');
    execute format('revoke all on function %s from public', item.signature);
    for api_role in select rolname from pg_roles where rolname in ('anon','authenticated')
    loop execute format('revoke all on function %s from %I', item.signature, api_role); end loop;
  end loop;

  -- Also deny browser roles on future owner-created objects. Lazy initializers
  -- only repeat the tables above; new app tables must join this migration.
  alter default privileges in schema public revoke all on tables from public;
  alter default privileges in schema public revoke all on sequences from public;
  alter default privileges in schema public revoke execute on functions from public;
  for api_role in select rolname from pg_roles where rolname in ('anon','authenticated')
  loop
    execute format('revoke all on all sequences in schema public from %I', api_role);
    execute format('alter default privileges in schema public revoke all on tables from %I', api_role);
    execute format('alter default privileges in schema public revoke all on sequences from %I', api_role);
    execute format('alter default privileges in schema public revoke execute on functions from %I', api_role);
  end loop;
end
$private$;
