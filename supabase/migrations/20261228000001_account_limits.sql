-- No single account can stop the shared jobs, fill the database, or break the
-- demo for its other visitors. The limits are far above what the apps let people enter.
-- To undo: drop the constraints, policies and triggers made here, and run the
-- function bodies of 20261224000004_plan.sql, 20261227000001_ai_limit.sql and
-- 20261227000004_push_limits.sql again.

-- ---------------------------------------------------------------------------
-- What a row may hold
-- ---------------------------------------------------------------------------

alter table public.tasks
  add constraint tasks_due_range check (due_at >= '2000-01-01T00:00:00Z' and due_at < '2101-01-01T00:00:00Z'),
  add constraint tasks_anchor_range check (series_anchor >= date '1999-12-31' and series_anchor <= date '2101-01-01'),
  add constraint tasks_remind_range check (remind_minutes_before <= 1440),
  add constraint tasks_lengths check (length(title) <= 1000 and length(description) <= 5000 and length(not_done_reason) <= 2000 and length(tags::text) <= 4000);
alter table public.transactions
  add constraint transactions_lengths check (length(title) <= 500 and length(notes) <= 2000 and length(payment_method) <= 200 and length(raw_text) <= 4000 and length(receipt_path) <= 300);
alter table public.notes add constraint notes_lengths check (length(title) <= 1000 and length(body) <= 40000);
alter table public.categories add constraint categories_lengths check (length(name) <= 200 and length(color) <= 40 and length(icon) <= 100);
alter table public.recurring_rules add constraint recurring_rules_template_length check (length(template::text) <= 8000);
alter table public.profiles
  add constraint profiles_name_length check (length(full_name) <= 200),
  add constraint profiles_quiet_length check (length(quiet_hours::text) <= 500),
  -- Postgres also takes zones like 'XYZ5' that no browser or phone can read.
  add constraint profiles_timezone_name check (timezone in ('UTC', 'GMT') or (timezone ~ '^[A-Za-z_]+(/[A-Za-z0-9_+-]+)+$' and timezone !~* '^(posix|right)/'));

create function public.is_cost_list(p_items jsonb) returns boolean
language sql immutable set search_path = ''
as $$
  select jsonb_array_length(p_items) <= 200 and length(p_items::text) <= 100000
    and not jsonb_path_exists(p_items, 'strict $[*] ? (@.type() != "object")')
    and not jsonb_path_exists(p_items, 'lax $[*] ? (@.amount.type() != "number" || @.yearly.type() != "number")');
$$;
revoke execute on function public.is_cost_list(jsonb) from public, anon;
grant execute on function public.is_cost_list(jsonb) to authenticated;
alter table public.month_notes add constraint month_notes_range check (month >= date '2000-01-01' and month < date '2101-01-01');
-- The same limits as for a browser, now also for phones.
alter table public.push_tokens add constraint push_tokens_lengths check (length(token) <= 1000 and length(p256dh) <= 200 and length(auth) <= 100);
-- Written by the monthly job only; no app uses it.
revoke insert, update, delete on public.budget_history from authenticated;
alter table public.budget_settings add constraint budget_settings_items check (public.is_cost_list(fixed_items) and public.is_cost_list(variable_items));

-- ---------------------------------------------------------------------------
-- How many rows an account may hold
-- ---------------------------------------------------------------------------

-- Only what comes in through the API counts; the scheduled jobs have limits of their own.
create function public.limit_rows() returns trigger
language plpgsql security definer set search_path = ''
as $$
declare
  v_user uuid := auth.uid();
  v_count bigint;
begin
  if v_user is null then return null; end if;
  -- One at a time for an account, or several at once would each miss the others' rows.
  perform pg_advisory_xact_lock(hashtextextended(tg_table_name || v_user::text, 0));
  execute format('select count(*) from public.%I where user_id = $1', tg_table_name) into v_count using v_user;
  if v_count > tg_argv[0]::bigint then
    raise exception 'This account has reached its limit of % %', tg_argv[0], replace(tg_table_name, '_', ' ') using errcode = 'check_violation';
  end if;
  return null;
end
$$;
revoke execute on function public.limit_rows() from public, anon, authenticated;

create trigger limit_rows after insert on public.transactions for each statement execute function public.limit_rows('50000');
create trigger limit_rows after insert on public.tasks for each statement execute function public.limit_rows('20000');
create trigger limit_rows after insert on public.notes for each statement execute function public.limit_rows('2000');
create trigger limit_rows after insert on public.categories for each statement execute function public.limit_rows('300');
create trigger limit_rows after insert on public.recurring_rules for each statement execute function public.limit_rows('200');
create trigger limit_rows after insert on public.payee_names for each statement execute function public.limit_rows('5000');
create trigger limit_rows after insert on public.push_tokens for each statement execute function public.limit_rows('50');

create index if not exists recurring_rules_user on public.recurring_rules (user_id);

-- ---------------------------------------------------------------------------
-- Files
-- ---------------------------------------------------------------------------

create function public.may_store(p_bucket text) returns boolean
language sql stable security definer set search_path = ''
as $$
  select not exists (select 1 from public.profiles as p where p.id = (select auth.uid()) and p.is_demo)
    and (select count(*) from storage.objects as o where o.bucket_id = p_bucket
          -- Everything that starts with "<user>/": "0" comes right after "/". This way the index on names is used.
          and o.name collate "C" >= (select auth.uid())::text || '/' and o.name collate "C" < (select auth.uid())::text || '0')
      < case p_bucket when 'avatars' then 10 else 1000 end;
$$;
revoke execute on function public.may_store(text) from public, anon;
grant execute on function public.may_store(text) to authenticated;

-- Every visitor of the demo could read what another one put there, so the demo takes no files.
create policy files_limits on storage.objects as restrictive for insert to authenticated
  with check (bucket_id not in ('receipts', 'avatars') or (array_length(string_to_array(name, '/'), 1) = 2 and public.may_store(bucket_id)));

-- ---------------------------------------------------------------------------
-- Sign-in
-- ---------------------------------------------------------------------------

-- The demo's sign-in is shared: what is stored with it goes to every visitor.
create function public.guard_demo_extra() returns trigger
language plpgsql security definer set search_path = ''
as $$
begin
  if (new.raw_user_meta_data is distinct from old.raw_user_meta_data
      or coalesce(new.email_change, '') is distinct from coalesce(old.email_change, ''))
     and exists (select 1 from public.profiles as p where p.id = old.id and p.is_demo) then
    raise exception 'demo account is read-only for credentials' using errcode = 'insufficient_privilege';
  end if;
  return new;
end
$$;
create trigger guard_demo_extra before update of raw_user_meta_data, email_change on auth.users
  for each row execute function public.guard_demo_extra();

-- A sign-in token works for up to an hour after "Sign out everywhere". It can't sign a browser up for notifications in that time.
create function public.session_open() returns boolean
language sql stable security definer set search_path = ''
as $$
  select (auth.jwt() ->> 'session_id') is null
    or exists (select 1 from auth.sessions as s where s.id::text = auth.jwt() ->> 'session_id');
$$;
revoke execute on function public.session_open() from public, anon;
grant execute on function public.session_open() to authenticated;
create policy push_tokens_session on public.push_tokens as restrictive for insert to authenticated
  with check ((select public.session_open()));
create policy push_tokens_session_update on public.push_tokens as restrictive for update to authenticated
  using ((select public.session_open()));

-- ---------------------------------------------------------------------------
-- The AI's day is India's for everyone: another time zone gave a new allowance.
-- ---------------------------------------------------------------------------

create or replace function public.claim_ai_request(p_user uuid)
returns table (used integer, allowed integer, ok boolean)
language plpgsql
security invoker
set search_path = ''
as $$
declare
  v_allowed integer;
  v_day date;
  v_count integer;
begin
  select case when p.is_demo then 5 else 30 end, (now() at time zone 'Asia/Kolkata')::date
    into v_allowed, v_day
    from public.profiles as p where p.id = p_user;
  if not found then
    raise exception 'claim_ai_request: no profile for user %', p_user;
  end if;

  -- One statement, so two requests at once can't both take the last one.
  insert into public.ai_usage as u (user_id, day, count) values (p_user, v_day, 1)
    on conflict (user_id, day) do update set count = u.count + 1 where u.count < v_allowed
    returning u.count into v_count;
  if v_count is null then
    return query select v_allowed, v_allowed, false;
  else
    return query select v_count, v_allowed, true;
  end if;
end
$$;

create or replace function public.return_ai_request(p_user uuid)
returns void
language sql
security invoker
set search_path = ''
as $$
  update public.ai_usage as u set count = greatest(u.count - 1, 0)
  from public.profiles as p
  where p.id = p_user and u.user_id = p_user and u.day = (now() at time zone 'Asia/Kolkata')::date;
$$;

-- ---------------------------------------------------------------------------
-- Jobs for everyone
-- ---------------------------------------------------------------------------

create or replace function public.tasks_before()
returns trigger
language plpgsql
security invoker
set search_path = ''
as $$
declare
  v_tz text;
begin
  if new.status <> 'done' then
    new.completed_at := null;
  elsif new.completed_at is null then
    new.completed_at := pg_catalog.now();
  end if;

  if new.due_at is null then
    new.series_anchor := null;
  elsif tg_op = 'INSERT' or new.due_at is distinct from old.due_at then
    if tg_op = 'UPDATE' or new.series_anchor is null then
      select p.timezone into v_tz from public.profiles as p where p.id = new.user_id;
      v_tz := coalesce(v_tz, 'Asia/Kolkata');
      -- Another time on the same day keeps the series: "on the 31st" stays the 31st.
      if tg_op = 'INSERT' or old.series_anchor is null
         or (new.due_at at time zone v_tz)::date is distinct from (old.due_at at time zone v_tz)::date then
        new.series_anchor := (new.due_at at time zone v_tz)::date;
      end if;
    end if;
  end if;
  return new;
end
$$;

-- As before, and at most 2000 entries for one person in a run. The rest follows the next night.
create or replace function public.process_recurring_rules(p_until date default current_date)
returns integer
language plpgsql
security definer
set search_path = ''
as $$
declare
  c_max_per_rule constant integer := 400;
  c_max_per_user constant integer := 2000;
  v_user uuid;
  v_user_posted integer := 0;
  r record;
  v_tz text;
  v_posted integer;
  v_category uuid;
  v_n integer;
  v_occ date;
  v_last date;
  v_rows integer;
  v_rule_rows integer;
  v_total integer := 0;
begin
  if p_until is null then
    raise exception 'p_until must not be null';
  end if;

  for r in
    select rr.id, rr.user_id, rr.template, rr.frequency, rr.anchor_date, rr.next_date, rr.end_date
    from public.recurring_rules as rr
    where rr.active
      and rr.next_date <= p_until
      and (rr.end_date is null or rr.next_date <= rr.end_date)
    order by rr.user_id, rr.id
    for update skip locked
  loop
    begin
      v_rule_rows := 0;
      v_posted := 0;
      if r.user_id is distinct from v_user then
        v_user := r.user_id;
        v_user_posted := 0;
      end if;

      select p.timezone into v_tz from public.profiles as p where p.id = r.user_id;
      v_tz := coalesce(v_tz, 'Asia/Kolkata');

      v_category := null;
      if r.template ? 'category_id' then
        select c.id into v_category
        from public.categories as c
        where c.id = (r.template ->> 'category_id')::uuid and c.user_id = r.user_id;
      end if;

      v_last := least(p_until, coalesce(r.end_date, p_until));

      -- Start at the occurrence index nearest next_date (never past it).
      v_n := case r.frequency
        when 'daily' then r.next_date - r.anchor_date
        when 'weekly' then (r.next_date - r.anchor_date + 6) / 7
        when 'yearly' then extract(year from r.next_date)::int - extract(year from r.anchor_date)::int
        else (extract(year from r.next_date)::int * 12 + extract(month from r.next_date)::int)
           - (extract(year from r.anchor_date)::int * 12 + extract(month from r.anchor_date)::int)
      end;

      loop
        v_occ := case r.frequency
          when 'daily' then r.anchor_date + v_n
          when 'weekly' then r.anchor_date + 7 * v_n
          when 'yearly' then (r.anchor_date + pg_catalog.make_interval(years => v_n))::date
          else (r.anchor_date + pg_catalog.make_interval(months => v_n))::date
        end;
        exit when v_occ > v_last;

        if v_occ >= r.next_date then
          -- Cap reached: v_occ is the first occurrence not posted.
          exit when v_posted >= c_max_per_rule or v_user_posted >= c_max_per_user;
          v_posted := v_posted + 1;
          v_user_posted := v_user_posted + 1;
          insert into public.transactions
            (user_id, category_id, type, amount, title, notes, payment_method,
             occurred_at, source, recurring_rule_id)
          values (
            r.user_id,
            v_category,
            (r.template ->> 'type')::public.tx_type,
            (r.template ->> 'amount')::numeric(12,2),
            r.template ->> 'title',
            r.template ->> 'notes',
            r.template ->> 'payment_method',
            (v_occ + time '12:00') at time zone v_tz,
            'recurring',
            r.id
          )
          on conflict (user_id, recurring_rule_id, local_date) do nothing;
          get diagnostics v_rows = row_count;
          v_rule_rows := v_rule_rows + v_rows;
        end if;

        v_n := v_n + 1;
      end loop;

      update public.recurring_rules set next_date = v_occ where id = r.id;
      v_total := v_total + v_rule_rows;
    exception when others then
      raise warning 'process_recurring_rules: skipped rule %: %', r.id, sqlerrm;
    end;
  end loop;

  return v_total;
end
$$;

-- As before, without anything one person's odd dates or long titles could break.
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
  ), near as materialized (
    -- Taken apart first, so no time is worked out from a date far outside the calendar.
    select t.user_id, t.id, left(t.title, 200) as title, t.due_at, t.remind_minutes_before, t.priority
    from people as p join public.tasks as t on t.user_id = p.id
    where t.deleted_at is null and t.status in ('todo', 'in_progress') and t.remind_minutes_before between 0 and 1440
      and t.due_at > p_now - interval '2 days' and t.due_at < p_now + interval '3 days'
  ), tasks as (
    select p.id, t.id as task, t.title, d.due, d.due::time >= '23:59' as whole_day, p.now_local,
      case when d.due::time >= '23:59' then (d.due::date - (t.remind_minutes_before >= 1440)::int + time '09:00') at time zone p.timezone
           when t.remind_minutes_before = 1440 then (d.due - interval '1 day') at time zone p.timezone
           else t.due_at - make_interval(mins => t.remind_minutes_before) end as at
    from people as p
    join near as t on t.user_id = p.id
    cross join lateral (select t.due_at at time zone p.timezone as due) as d
    where (not p.quiet or (p.urgent and t.priority = 'urgent'))
  ), due as (
    select t.id, t.task || '@' || pg_catalog.to_char(t.at at time zone 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"') as key, 'task' as kind, t.title,
      'Due ' || case when t.due::date = t.now_local::date then case when t.whole_day then 'today' else 'at ' || pg_catalog.to_char(t.due, 'FMHH12:MI AM') end
                else pg_catalog.to_char(t.due, 'FMDy FMDD Mon') || case when t.whole_day then '' else ' · ' || pg_catalog.to_char(t.due, 'FMHH12:MI AM') end end as body
    from tasks as t where t.at <= p_now and t.at > p_now - interval '1 hour'
    union all
    select p.id, n.id::text, 'limit',
      left(n.payload ->> 'name', 100) || case when n.payload ->> 'level' = '80' then ' passed 80% of its limit'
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
