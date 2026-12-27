-- Task reminders and limit alerts for a browser in which FinanceTask is closed.
-- Once a minute the `push` Edge Function asks claim_pushes() what to send; see
-- 20261227000003_push_cron.sql. Phones plan their own reminders.

-- For a browser `token` is the address to send to. Only the browsers' own push
-- services: the server calls this address, so it can't be just anything.
alter table public.push_tokens add column p256dh text, add column auth text;
alter table public.push_tokens add constraint push_tokens_web_check check (platform <> 'web' or (
  p256dh is not null and length(p256dh) <= 200 and auth is not null and length(auth) <= 100 and length(token) <= 1000
  and token ~ '^https://(fcm\.googleapis\.com|([a-z0-9-]+\.)*(push\.services\.mozilla\.com|notify\.windows\.com|push\.apple\.com))/'
));

-- Every visitor shares the demo account, so nobody gets its reminders.
create policy push_tokens_not_demo on public.push_tokens as restrictive for insert to authenticated
  with check (not exists (select 1 from public.profiles as p where p.id = (select auth.uid()) and p.is_demo));

-- What was sent already, so nothing comes twice.
create table public.push_sent (
  user_id uuid not null references auth.users (id) on delete cascade,
  key text not null,
  sent_at timestamptz not null default now(),
  primary key (user_id, key)
);
alter table public.push_sent enable row level security;
revoke all on public.push_sent from anon, authenticated;

-- What has come due in the last hour and wasn't sent, once for each browser.
-- The times and the key are the same as reminderAt() and remindersDue() in packages/core.
create function public.claim_pushes(p_now timestamptz default now())
returns table (user_id uuid, key text, kind text, title text, body text, token text, p256dh text, auth text)
language sql
security invoker
set search_path = ''
as $$
  delete from public.push_sent as s where s.sent_at < p_now - interval '7 days';

  with people as (
    select p.id, p.timezone, l.t as now_local, coalesce((p.quiet_hours ->> 'urgent')::boolean, false) as urgent,
      case when q.a is null or q.b is null or q.a = q.b then false
           when q.a < q.b then l.t::time >= q.a and l.t::time < q.b
           else l.t::time >= q.a or l.t::time < q.b end as quiet
    from public.profiles as p
    cross join lateral (select p_now at time zone p.timezone as t) as l
    cross join lateral (select (p.quiet_hours ->> 'from')::time as a, (p.quiet_hours ->> 'until')::time as b) as q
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
  ), fresh as (
    insert into public.push_sent as s (user_id, key, sent_at) select due.id, due.key, p_now from due
    on conflict do nothing returning s.user_id, s.key
  )
  select due.id, due.key, due.kind, due.title, due.body, d.token, d.p256dh, d.auth
  from due join fresh on fresh.user_id = due.id and fresh.key = due.key
  join public.push_tokens as d on d.user_id = due.id and d.platform = 'web';
$$;

revoke execute on function public.claim_pushes(timestamptz) from public, anon, authenticated;
grant execute on function public.claim_pushes(timestamptz) to service_role;
