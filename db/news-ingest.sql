-- append_news_articles: the only writer for collected reporting.
--
-- Kept in its own file so the same definition is applied by local setup, the
-- production migration and the integration tests. A global advisory lock used
-- to serialise every topic; scoping it per topic removes that queue without
-- losing the read-then-write protection inside one topic.
create or replace function public.append_news_articles(p_beat_id text, p_articles jsonb)
returns integer
language plpgsql
set search_path to ''
as $function$
declare inserted_count integer;
begin
  -- Per-topic lock: different topics no longer queue behind one global writer.
  perform pg_advisory_xact_lock(hashtext('news_articles:' || p_beat_id));
  if jsonb_typeof(p_articles) <> 'array' or jsonb_array_length(p_articles) > 1000 then
    raise exception 'Invalid article batch';
  end if;
  insert into public.news_articles(beat_id, provider_uri, title, excerpt, url, source, published_at)
  select p_beat_id,
         batch.item->>'provider_uri',
         left(batch.item->>'title', 240),
         left(coalesce(batch.item->>'excerpt', ''), 320),
         batch.item->>'url',
         left(batch.item->>'source', 120),
         (batch.item->>'published_at')::timestamptz
  from (
    -- Collapse repeats *inside* one batch first: Google often returns the same
    -- headline twice in a single response, and a `not exists` cannot see a row its
    -- own statement has not written yet.
    select distinct on (lower(trim(item->>'title')), lower(trim(coalesce(item->>'source', '')))) item
    from jsonb_array_elements(p_articles) item
    order by lower(trim(item->>'title')), lower(trim(coalesce(item->>'source', ''))), item->>'published_at'
  ) batch
  where (batch.item->>'published_at')::timestamptz >= now() - interval '30 days'
    and (batch.item->>'published_at')::timestamptz <= now() + interval '5 minutes'
    -- ...then against what is already stored for this topic. The same headline from
    -- the same publisher is the same story, whatever URL Google gave it this time.
    and not exists (
      select 1 from public.news_articles existing
      where existing.beat_id = p_beat_id
        and lower(trim(existing.title)) = lower(trim(batch.item->>'title'))
        and lower(trim(existing.source)) = lower(trim(coalesce(batch.item->>'source', '')))
        and existing.published_at >= now() - interval '30 days'
    )
  on conflict (beat_id, url) do nothing;
  get diagnostics inserted_count = row_count;

  insert into public.news_ingestion_status(beat_id, last_checked_at, last_success_at, last_error, last_article_count)
  values (p_beat_id, now(), now(), null, inserted_count)
  on conflict (beat_id) do update set
    last_checked_at = excluded.last_checked_at,
    last_success_at = excluded.last_success_at,
    last_error = null,
    last_article_count = excluded.last_article_count;

  return inserted_count;
end;
$function$;
