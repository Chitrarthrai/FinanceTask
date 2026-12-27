-- One person's odd data or many browsers must not hold up everyone's reminders.
-- quiet_hours is written by the person: anything that isn't a time counts as no
-- quiet hours, where before it made claim_pushes() fail for all.
-- The rest is as in 20261227000002_push.sql.
create or replace function public.claim_pushes(p_now timestamptz default now())
returns table (user_id uuid, key text, kind text, title text, body text, token text, p256dh text, auth text)
language sql
security invoker
set search_path = ''
as $$
  delete from public.push_sent as s where s.sent_at < p_now - interval '7 days';

  with people as (
    select p.id, p.timezone, l.t as now_local, coalesce(p.quiet_hours ->> 'urgent' = 'true', false) as urgent,
      case when q.a is null or q.b is null or q.a = q.b then false
           when q.a < q.b then l.t::time >= q.a and l.t::time < q.b
           else l.t::time >= q.a or l.t::time < q.b end as quiet
    from public.profiles as p
    cross join lateral (select p_now at time zone p.timezone as t) as l
    cross join lateral (
      select case when p.quiet_hours ->> 'from' ~ '^([01][0-9]|2[0-3]):[0-5][0-9]$' then (p.quiet_hours ->> 'from')::time end as a,
             case when p.quiet_hours ->> 'until' ~ '^([01][0-9]|2[0-3]):[0-5][0-9]$' then (p.quiet_hours ->> 'until')::time end as b
    ) as q
    where not p.is_demo and exists (select 1 from public.push_tokens as d where d.user_id = p.id and d.platform = 'web')
  ), tasks as (
    select p.id, t.id as task, t.title, d.due, d.due::time >= '23:59' as whole_day, p.now_local,
      case when d.due::time >= '23:59' then (d.due::date - (t.remind_minutes_before >= 1440)::int + time '09:00') at time zone p.timezone
           when t.remind_minutes_before = 1440 then (d.due - interval '1 day') at time zone p.timezone
           else t.due_at - make_interval(mins => t.remind_minutes_before) end as at
    from people as p
    join public.tasks as t on t.user_id = p.id
    cross join lateral (select t.due_at at time zone p.timezone as due) as d
    where t.deleted_at is null and t.status in ('todo', 'in_progress') and t.due_at is not null and t.remind_minutes_before is not null
      and (not p.quiet or (p.urgent and t.priority = 'urgent'))
  ), due as (
    select t.id, t.task || '@' || pg_catalog.to_char(t.at at time zone 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"') as key, 'task' as kind, t.title,
      'Due ' || case when t.due::date = t.now_local::date then case when t.whole_day then 'today' else 'at ' || pg_catalog.to_char(t.due, 'FMHH12:MI AM') end
                else pg_catalog.to_char(t.due, 'FMDy FMDD Mon') || case when t.whole_day then '' else ' · ' || pg_catalog.to_char(t.due, 'FMHH12:MI AM') end end as body
    from tasks as t where t.at <= p_now and t.at > p_now - interval '1 hour'
    union all
    select p.id, n.id::text, 'limit',
      (n.payload ->> 'name') || case when n.payload ->> 'level' = '80' then ' passed 80% of its limit'
        when (n.payload ->> 'spent')::numeric > (n.payload ->> 'limit')::numeric then ' went over its limit' else ' reached its limit' end,
      'Open FinanceTask to see it'
    from people as p join public.notifications as n on n.user_id = p.id
    where not p.quiet and n.kind = 'category_limit' and n.read_at is null and n.created_at <= p_now and n.created_at > p_now - interval '1 hour'
  ), picked as (
    -- The API returns 1000 rows at most: 200 messages to 5 browsers each. What doesn't fit goes a minute later.
    select w.id, w.key from (
      select due.id, due.key, row_number() over (partition by due.id order by due.key) as n
      from due where not exists (select 1 from public.push_sent as s where s.user_id = due.id and s.key = due.key)
    ) as w where w.n <= 10 order by w.n, w.id limit 200
  ), fresh as (
    insert into public.push_sent as s (user_id, key, sent_at) select picked.id, picked.key, p_now from picked
    on conflict do nothing returning s.user_id, s.key
  )
  select due.id, due.key, due.kind, due.title, due.body, d.token, d.p256dh, d.auth
  from due join fresh on fresh.user_id = due.id and fresh.key = due.key
  cross join lateral (
    select t.token, t.p256dh, t.auth from public.push_tokens as t
    where t.user_id = due.id and t.platform = 'web' order by t.updated_at desc, t.token limit 5
  ) as d;
$$;
