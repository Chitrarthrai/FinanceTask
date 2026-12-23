-- Phase 1 of docs/PLAN.md: budgets with a start date, category groups with a
-- memory, repeating tasks, limit alerts, deleting a category safely, month
-- notes, names for UPI IDs, the week's first day and profile photos.

-- ---------------------------------------------------------------------------
-- Budgets with a start date
-- ---------------------------------------------------------------------------

alter table public.budget_settings
  add column salary_day smallint not null default 1 check (salary_day between 1 and 31),
  -- Pocket money already gone this month when a first budget starts partway through it.
  add column already_spent numeric(12,2) not null default 0 check (already_spent >= 0);

comment on column public.budget_settings.fixed_items is
  'Array of { name, amount, yearly?, due_day?, due_month?, category_id? }. amount is rupees per month; yearly is the whole amount of a once-a-year cost.';
comment on column public.budget_settings.variable_items is
  'Same shape as fixed_items; amount is the monthly estimate.';

-- budget_settings holds the newest budget. This table holds which budget counted
-- from which day. Only the trigger below writes it, so no app can change the past.
create table public.budget_versions (
  user_id uuid not null references public.profiles (id) on delete cascade,
  starts_on date not null,
  monthly_salary numeric(12,2) not null default 0,
  fixed_items jsonb not null default '[]'::jsonb,
  variable_items jsonb not null default '[]'::jsonb,
  savings_mode text not null default 'percent',
  savings_value numeric(12,2) not null default 0,
  emergency_fund numeric(12,2) not null default 0,
  already_spent numeric(12,2) not null default 0,
  created_at timestamptz not null default now(),
  primary key (user_id, starts_on)
);
alter table public.budget_versions enable row level security;
revoke all on public.budget_versions from anon;
revoke insert, update, delete on public.budget_versions from authenticated;
create policy budget_versions_select on public.budget_versions for select to authenticated
  using (user_id = (select auth.uid()));

-- Every budget so far counted for all time, so existing numbers don't move.
insert into public.budget_versions
  (user_id, starts_on, monthly_salary, fixed_items, variable_items, savings_mode, savings_value, emergency_fund)
select user_id, date '2000-01-01', monthly_salary, fixed_items, variable_items, savings_mode, savings_value, emergency_fund
from public.budget_settings;

-- Definer: users have no write access to budget_versions.
create function public.record_budget_version()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_today date;
  v_starts date;
begin
  if tg_op = 'UPDATE'
     and (new.monthly_salary, new.fixed_items, new.variable_items, new.savings_mode, new.savings_value, new.emergency_fund, new.already_spent)
         is not distinct from
         (old.monthly_salary, old.fixed_items, old.variable_items, old.savings_mode, old.savings_value, old.emergency_fund, old.already_spent)
  then
    return null;
  end if;

  select (pg_catalog.now() at time zone p.timezone)::date into v_today
  from public.profiles as p where p.id = new.user_id;

  -- A change starts tomorrow, so today's amount never moves under you. A first
  -- budget starts today, and can be corrected for the rest of that day.
  v_starts := v_today;
  if coalesce((select v.monthly_salary > 0 from public.budget_versions as v
               where v.user_id = new.user_id and v.starts_on <= v_today
               order by v.starts_on desc limit 1), false)
     and exists (select 1 from public.budget_versions as v
                 where v.user_id = new.user_id and v.starts_on < v_today and v.monthly_salary > 0)
  then
    v_starts := v_today + 1;
  end if;

  delete from public.budget_versions as v where v.user_id = new.user_id and v.starts_on >= v_starts;
  insert into public.budget_versions
    (user_id, starts_on, monthly_salary, fixed_items, variable_items, savings_mode, savings_value, emergency_fund, already_spent)
  values
    (new.user_id, v_starts, new.monthly_salary, new.fixed_items, new.variable_items, new.savings_mode, new.savings_value, new.emergency_fund, new.already_spent);
  return null;
end
$$;

create trigger budget_settings_record_version
  after insert or update on public.budget_settings
  for each row execute function public.record_budget_version();

create or replace function public.snapshot_budget_month(p_month date)
returns integer
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_first date;
  v_next date;
  v_rows integer;
begin
  if p_month is null then
    raise exception 'p_month must not be null';
  end if;
  v_first := pg_catalog.make_date(extract(year from p_month)::int, extract(month from p_month)::int, 1);
  v_next := (v_first + interval '1 month')::date;

  insert into public.budget_history (user_id, month, snapshot)
  select
    bs.user_id,
    v_first,
    jsonb_build_object(
      'settings', jsonb_build_object(
        'monthly_salary', cur.monthly_salary,
        'fixed_items', cur.fixed_items,
        'variable_items', cur.variable_items,
        'savings_mode', cur.savings_mode,
        'savings_value', cur.savings_value,
        'emergency_fund', cur.emergency_fund),
      'income', coalesce(tot.income, 0),
      'expenses', coalesce(tot.expenses, 0),
      'by_category', coalesce(cat.items, '[]'::jsonb))
  from public.budget_settings as bs
  -- The budget that was in force at the end of that month.
  cross join lateral (
    select x.* from (
      select v.starts_on, v.monthly_salary, v.fixed_items, v.variable_items, v.savings_mode, v.savings_value, v.emergency_fund
      from public.budget_versions as v
      where v.user_id = bs.user_id and v.starts_on < v_next
      union all
      select null::date, bs.monthly_salary, bs.fixed_items, bs.variable_items, bs.savings_mode, bs.savings_value, bs.emergency_fund
    ) as x
    order by x.starts_on desc nulls last
    limit 1
  ) as cur
  left join lateral (
    select
      sum(t.amount) filter (where t.type = 'income') as income,
      sum(t.amount) filter (where t.type = 'expense') as expenses
    from public.transactions as t
    where t.user_id = bs.user_id
      and t.deleted_at is null
      and t.review_status = 'approved'
      and t.local_date >= v_first and t.local_date < v_next
  ) as tot on true
  left join lateral (
    select jsonb_agg(
             jsonb_build_object('category_id', s.category_id, 'name', c.name, 'kind', c.kind, 'amount', s.amount)
             order by s.amount desc, c.name) as items
    from (
      select t.category_id, sum(t.amount) as amount
      from public.transactions as t
      where t.user_id = bs.user_id
        and t.type = 'expense'
        and t.deleted_at is null
        and t.review_status = 'approved'
        and t.local_date >= v_first and t.local_date < v_next
      group by t.category_id
    ) as s
    left join public.categories as c on c.id = s.category_id
  ) as cat on true
  on conflict (user_id, month) do update
    set snapshot = excluded.snapshot, created_at = pg_catalog.now();

  get diagnostics v_rows = row_count;
  return v_rows;
end
$$;

-- ---------------------------------------------------------------------------
-- Yearly repeats (the same job as before, with one more frequency)
-- ---------------------------------------------------------------------------

create or replace function public.process_recurring_rules(p_until date default current_date)
returns integer
language plpgsql
security definer
set search_path = ''
as $$
declare
  c_max_per_rule constant integer := 400;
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
    order by rr.id
    for update skip locked
  loop
    begin
      v_rule_rows := 0;
      v_posted := 0;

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
          exit when v_posted >= c_max_per_rule;
          v_posted := v_posted + 1;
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

-- ---------------------------------------------------------------------------
-- Categories: which group one was in, and until when
-- ---------------------------------------------------------------------------

-- [{ "kind": "pocket", "until": "2026-12-24" }, ...]: the group up to and
-- including that day. The current kind counts from the day after the last entry.
alter table public.categories add column kind_history jsonb not null default '[]'::jsonb;

create function public.categories_keep_kind()
returns trigger
language plpgsql
security invoker
set search_path = ''
as $$
declare
  v_today date;
begin
  if tg_op = 'INSERT' then
    new.kind_history := '[]'::jsonb;
    return new;
  end if;
  new.kind_history := old.kind_history; -- never taken from the client
  if new.kind = old.kind then
    return new;
  end if;

  if (new.kind = 'income') <> (old.kind = 'income')
     and exists (select 1 from public.transactions as t where t.category_id = old.id and t.user_id = old.user_id) then
    raise exception 'category_in_use' using errcode = 'check_violation';
  end if;

  select (pg_catalog.now() at time zone p.timezone)::date into v_today
  from public.profiles as p where p.id = old.user_id;
  v_today := coalesce(v_today, (pg_catalog.now() at time zone 'Asia/Kolkata')::date);
  -- A second change on the same day keeps the group the day began with.
  if not exists (select 1 from jsonb_array_elements(old.kind_history) as h where (h ->> 'until')::date >= v_today) then
    new.kind_history := old.kind_history || jsonb_build_array(jsonb_build_object('kind', old.kind, 'until', v_today));
  end if;
  return new;
end
$$;

create trigger categories_keep_kind
  before insert or update on public.categories
  for each row execute function public.categories_keep_kind();

-- Deletes a category as one step. Its transactions are moved to p_move_to, or
-- deleted (Undo can't bring back the category, only the rows). Returns how many.
-- Invoker: row level security keeps it to the caller's own rows.
create function public.delete_category(p_category uuid, p_move_to uuid default null, p_delete_transactions boolean default false)
returns integer
language plpgsql
security invoker
set search_path = ''
as $$
declare
  v_user uuid := (select auth.uid());
  v_from public.category_kind;
  v_to public.category_kind;
  v_live integer;
begin
  select c.kind into v_from from public.categories as c where c.id = p_category and c.user_id = v_user for update;
  if not found or p_move_to = p_category then
    raise exception 'category_not_found' using errcode = 'no_data_found';
  end if;

  select count(*) into v_live from public.transactions as t
  where t.user_id = v_user and t.category_id = p_category and t.deleted_at is null;

  if p_move_to is not null then
    select c.kind into v_to from public.categories as c where c.id = p_move_to and c.user_id = v_user for update;
    if not found then
      raise exception 'category_not_found' using errcode = 'no_data_found';
    end if;
    if (v_from = 'income') <> (v_to = 'income') then
      raise exception 'category_kind_mismatch' using errcode = 'check_violation';
    end if;
    update public.transactions set category_id = p_move_to where user_id = v_user and category_id = p_category;
    update public.tasks set category_id = p_move_to where user_id = v_user and category_id = p_category;
    update public.payee_names set category_id = p_move_to where user_id = v_user and category_id = p_category;
    update public.recurring_rules
    set template = jsonb_set(template, '{category_id}', to_jsonb(p_move_to::text))
    where user_id = v_user and template ->> 'category_id' = p_category::text;
  elsif p_delete_transactions then
    update public.transactions set deleted_at = pg_catalog.now()
    where user_id = v_user and category_id = p_category and deleted_at is null;
    update public.recurring_rules set active = false
    where user_id = v_user and template ->> 'category_id' = p_category::text;
  elsif v_live > 0 then
    raise exception 'category_has_transactions' using errcode = 'check_violation';
  end if;

  delete from public.categories where id = p_category and user_id = v_user;
  return v_live;
end
$$;

-- What a new account starts with. Existing accounts keep their categories.
create or replace function public.insert_default_categories(p_user uuid)
returns void
language sql
security invoker
set search_path = ''
as $$
  insert into public.categories (user_id, name, kind, color, icon)
  values
    (p_user, 'Rent',        'fixed',    '#6366F1', 'home'),
    (p_user, 'Electricity', 'variable', '#0EA5E9', 'zap'),
    (p_user, 'Internet',    'variable', '#14B8A6', 'wifi'),
    (p_user, 'Food',        'pocket',   '#F97316', 'utensils'),
    (p_user, 'Groceries',   'pocket',   '#6366F1', 'shopping-cart'),
    (p_user, 'Transport',   'pocket',   '#14B8A6', 'car'),
    (p_user, 'Shopping',    'pocket',   '#EC4899', 'shopping-bag'),
    (p_user, 'Fun',         'pocket',   '#A855F7', 'film'),
    (p_user, 'Bills',       'pocket',   '#0EA5E9', 'receipt'),
    (p_user, 'Health',      'pocket',   '#22C55E', 'heart-pulse'),
    (p_user, 'Other',       'pocket',   '#64748B', 'circle-ellipsis'),
    (p_user, 'Salary',      'income',   '#10B981', 'wallet')
  on conflict (user_id, lower(name)) do nothing;
$$;

-- ---------------------------------------------------------------------------
-- Limit alerts: 80% and 100%, once each per category per month
-- ---------------------------------------------------------------------------

-- Definer: users can't insert notifications.
create function public.check_category_limit(p_user uuid, p_category uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  c record;
  v_first date;
  v_spent numeric;
  v_level integer;
begin
  select cat.name, cat.monthly_limit, (pg_catalog.now() at time zone p.timezone)::date as today into c
  from public.categories as cat
  join public.profiles as p on p.id = cat.user_id
  where cat.id = p_category and cat.user_id = p_user and cat.monthly_limit > 0;
  if not found then
    return;
  end if;

  v_first := c.today - (extract(day from c.today)::int - 1);
  select coalesce(sum(t.amount), 0) into v_spent
  from public.transactions as t
  where t.user_id = p_user and t.category_id = p_category and t.type = 'expense'
    and t.deleted_at is null and t.review_status = 'approved'
    and t.local_date >= v_first and t.local_date < (v_first + interval '1 month')::date;

  v_level := case when v_spent >= c.monthly_limit then 100 when v_spent >= 0.8 * c.monthly_limit then 80 end;
  if v_level is null then
    return;
  end if;
  insert into public.notifications (user_id, kind, dedupe_key, payload)
  select p_user, 'category_limit', 'limit:' || p_category || ':' || pg_catalog.to_char(v_first, 'YYYY-MM') || ':' || v_level,
         jsonb_build_object('category_id', p_category, 'name', c.name, 'limit', c.monthly_limit, 'spent', v_spent, 'level', v_level, 'month', v_first)
  -- After "limit reached", deleting something and passing 80% again is not news.
  where v_level = 100 or not exists (
    select 1 from public.notifications as n
    where n.user_id = p_user and n.dedupe_key = 'limit:' || p_category || ':' || pg_catalog.to_char(v_first, 'YYYY-MM') || ':100')
  on conflict (user_id, dedupe_key) do nothing;
end
$$;

create function public.transactions_check_limit()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if new.category_id is not null and new.type = 'expense' and new.deleted_at is null and new.review_status = 'approved' then
    perform public.check_category_limit(new.user_id, new.category_id);
  end if;
  return null;
end
$$;

create trigger transactions_check_limit
  after insert or update of amount, category_id, occurred_at, review_status, deleted_at, type on public.transactions
  for each row execute function public.transactions_check_limit();

create function public.categories_check_limit()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  perform public.check_category_limit(new.user_id, new.id);
  return null;
end
$$;

create trigger categories_check_limit
  after update of monthly_limit on public.categories
  for each row when (new.monthly_limit is distinct from old.monthly_limit)
  execute function public.categories_check_limit();

-- ---------------------------------------------------------------------------
-- Repeating tasks
-- ---------------------------------------------------------------------------

alter table public.tasks
  -- The day the series counts from, so "monthly on the 31st" survives February.
  add column series_anchor date,
  -- The task this one follows. One successor each, however often it is finished.
  add column repeats_task_id uuid,
  add constraint tasks_repeats_task_fkey
    foreign key (repeats_task_id, user_id) references public.tasks (id, user_id)
    on delete set null (repeats_task_id),
  add constraint tasks_repeats_task_key unique (user_id, repeats_task_id);

update public.tasks set repeat = 'none' where repeat <> 'none' and due_at is null;
alter table public.tasks add constraint tasks_repeat_due_check check (repeat = 'none' or due_at is not null);
update public.tasks as t
set series_anchor = (t.due_at at time zone coalesce((select p.timezone from public.profiles as p where p.id = t.user_id), 'Asia/Kolkata'))::date
where t.due_at is not null;

create function public.tasks_before()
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
      new.series_anchor := (new.due_at at time zone coalesce(v_tz, 'Asia/Kolkata'))::date;
    end if;
  end if;
  return new;
end
$$;

create trigger tasks_before
  before insert or update on public.tasks
  for each row execute function public.tasks_before();

-- Finishing a repeating task, or saying why it wasn't done, creates the next one:
-- the first date after this one that isn't already over. Taking that back removes
-- the next one again, unless it has been touched.
create function public.tasks_repeat()
returns trigger
language plpgsql
security invoker
set search_path = ''
as $$
declare
  v_tz text;
  v_due timestamp;
  v_today date;
  v_next date;
  v_n integer := 0;
begin
  if old.status in ('done', 'not_done') and new.status not in ('done', 'not_done') then
    delete from public.tasks as t
    where t.user_id = new.user_id and t.repeats_task_id = new.id and t.status = 'todo'
      and t.deleted_at is null and t.updated_at = t.created_at;
    return null;
  end if;
  if new.status not in ('done', 'not_done') or old.status in ('done', 'not_done')
     or new.repeat = 'none' or new.deleted_at is not null then
    return null;
  end if;

  select coalesce((select p.timezone from public.profiles as p where p.id = new.user_id), 'Asia/Kolkata') into v_tz;
  v_due := new.due_at at time zone v_tz;
  v_today := (pg_catalog.now() at time zone v_tz)::date;
  loop
    v_next := case new.repeat
      when 'daily' then new.series_anchor + v_n
      when 'weekly' then new.series_anchor + 7 * v_n
      when 'monthly' then (new.series_anchor + pg_catalog.make_interval(months => v_n))::date
      else (new.series_anchor + pg_catalog.make_interval(years => v_n))::date
    end;
    exit when v_next > v_due::date and v_next >= v_today;
    v_n := v_n + 1;
  end loop;

  insert into public.tasks
    (user_id, category_id, title, description, priority, due_at, remind_minutes_before, repeat, tags, series_anchor, repeats_task_id)
  values
    (new.user_id, new.category_id, new.title, new.description, new.priority, (v_next + v_due::time) at time zone v_tz,
     new.remind_minutes_before, new.repeat, new.tags, new.series_anchor, new.id)
  on conflict (user_id, repeats_task_id) do nothing;
  return null;
end
$$;

create trigger tasks_repeat
  after update of status on public.tasks
  for each row execute function public.tasks_repeat();

-- ---------------------------------------------------------------------------
-- Month notes (Reports)
-- ---------------------------------------------------------------------------

create table public.month_notes (
  user_id uuid not null references auth.users (id) on delete cascade,
  month date not null check (extract(day from month) = 1),
  body text not null default '' check (length(body) <= 5000),
  updated_at timestamptz not null default now(),
  primary key (user_id, month)
);
alter table public.month_notes enable row level security;
revoke all on public.month_notes from anon;
create policy month_notes_select on public.month_notes for select to authenticated using (user_id = (select auth.uid()));
create policy month_notes_insert on public.month_notes for insert to authenticated with check (user_id = (select auth.uid()));
create policy month_notes_update on public.month_notes for update to authenticated
  using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));
create policy month_notes_delete on public.month_notes for delete to authenticated using (user_id = (select auth.uid()));
create trigger month_notes_set_updated_at
  before update on public.month_notes
  for each row execute function public.set_updated_at();

-- ---------------------------------------------------------------------------
-- Names for UPI IDs, remembered from a corrected bank SMS; and the week's first day
-- ---------------------------------------------------------------------------

create table public.payee_names (
  user_id uuid not null references auth.users (id) on delete cascade,
  upi_id text not null check (length(upi_id) <= 255 and upi_id ~ '^[a-z0-9._-]+@[a-z0-9.-]+$'),
  name text not null check (length(btrim(name)) between 1 and 80),
  category_id uuid,
  updated_at timestamptz not null default now(),
  primary key (user_id, upi_id),
  foreign key (category_id, user_id) references public.categories (id, user_id) on delete set null (category_id)
);
alter table public.payee_names enable row level security;
revoke all on public.payee_names from anon;
create policy payee_names_select on public.payee_names for select to authenticated using (user_id = (select auth.uid()));
create policy payee_names_insert on public.payee_names for insert to authenticated with check (user_id = (select auth.uid()));
create policy payee_names_update on public.payee_names for update to authenticated
  using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));
create policy payee_names_delete on public.payee_names for delete to authenticated using (user_id = (select auth.uid()));
create trigger payee_names_set_updated_at
  before update on public.payee_names
  for each row execute function public.set_updated_at();

alter table public.profiles add column week_start smallint not null default 1 check (week_start in (0, 1)); -- 0 Sunday, 1 Monday
grant update (week_start) on public.profiles to authenticated;

-- ---------------------------------------------------------------------------
-- Profile photos: private bucket, one folder per user
-- ---------------------------------------------------------------------------

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('avatars', 'avatars', false, 2097152, array['image/jpeg', 'image/png', 'image/webp'])
on conflict (id) do update
  set public = false, file_size_limit = excluded.file_size_limit, allowed_mime_types = excluded.allowed_mime_types;

create policy avatars_insert on storage.objects for insert to authenticated
  with check (bucket_id = 'avatars' and (storage.foldername(name))[1] = (select auth.uid())::text);
create policy avatars_select on storage.objects for select to authenticated
  using (bucket_id = 'avatars' and (storage.foldername(name))[1] = (select auth.uid())::text);
create policy avatars_delete on storage.objects for delete to authenticated
  using (bucket_id = 'avatars' and (storage.foldername(name))[1] = (select auth.uid())::text);

-- Holds an object name in that bucket. "not valid" leaves older rows alone.
alter table public.profiles add constraint profiles_avatar_url_check
  check (avatar_url is null or starts_with(avatar_url, id::text || '/')) not valid;

-- ---------------------------------------------------------------------------
-- Demo: the same data, plus what is new above
-- ---------------------------------------------------------------------------

alter function public.seed_demo_data(uuid, date) rename to seed_demo_base;

create function public.seed_demo_data(p_user uuid, p_today date)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  delete from public.notifications where user_id = p_user;
  delete from public.month_notes where user_id = p_user;
  delete from public.payee_names where user_id = p_user;
  update public.profiles set week_start = 1, avatar_url = null where id = p_user;
  perform public.seed_demo_base(p_user, p_today);

  update public.budget_settings set
    salary_day = 1,
    already_spent = 0,
    fixed_items = '[{"name": "Rent", "amount": 22000, "due_day": 1}, {"name": "Maid", "amount": 4000, "due_day": 1}, {"name": "Insurance", "amount": 2500, "due_day": 1}]'::jsonb,
    variable_items = '[{"name": "Electricity", "amount": 2200}, {"name": "Internet", "amount": 1000, "due_day": 28}]'::jsonb
  where user_id = p_user;

  -- One budget, from the first month there is data for.
  delete from public.budget_versions where user_id = p_user;
  insert into public.budget_versions
    (user_id, starts_on, monthly_salary, fixed_items, variable_items, savings_mode, savings_value, emergency_fund)
  select user_id, (p_today - (extract(day from p_today)::int - 1) - interval '5 months')::date,
         monthly_salary, fixed_items, variable_items, savings_mode, savings_value, emergency_fund
  from public.budget_settings where user_id = p_user;
end
$$;

-- ---------------------------------------------------------------------------
-- Privileges
-- ---------------------------------------------------------------------------

revoke execute on function
  public.seed_demo_base(uuid, date), public.check_category_limit(uuid, uuid),
  public.record_budget_version(), public.categories_keep_kind(), public.transactions_check_limit(),
  public.categories_check_limit(), public.tasks_before(), public.tasks_repeat()
from public, anon, authenticated, service_role;

revoke execute on function public.seed_demo_data(uuid, date) from public, anon, authenticated;
grant execute on function public.seed_demo_data(uuid, date) to service_role;

revoke execute on function public.delete_category(uuid, uuid, boolean) from public, anon, service_role;
grant execute on function public.delete_category(uuid, uuid, boolean) to authenticated;

-- Give the demo what is new.
select public.reset_demo_accounts();
