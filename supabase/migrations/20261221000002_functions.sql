-- FinanceTask v2 functions: sign-up defaults, the month summary RPC, the
-- server jobs (recurring, snapshot, purge), the demo-account guard and the
-- demo seed.
--
-- Conventions:
--   * Every function sets search_path = '' and schema-qualifies every name.
--   * security definer only where the function must act for all users or on
--     auth.users; those are never executable by anon or authenticated.
--   * Each function has exactly one signature (no overloads).
--   * Supabase's default privileges grant EXECUTE on new functions to anon,
--     authenticated and service_role (and Postgres grants it to PUBLIC), so
--     every function below revokes explicitly and grants only what it needs.
--
-- Money in budget_settings.fixed_items / variable_items: each item is
-- { "name": text, "amount": number } with amount in rupees (major units, up to
-- 2 decimals), like every numeric(12,2) money column. The api layer converts
-- to integer paise for core's BudgetLine { name, amount: Minor }.

comment on column public.budget_settings.fixed_items is
  'Array of { "name": text, "amount": number } with amount in rupees (major units), like numeric(12,2) columns.';
comment on column public.budget_settings.variable_items is
  'Array of { "name": text, "amount": number } with amount in rupees (major units), like numeric(12,2) columns.';

-- ---------------------------------------------------------------------------
-- Default categories (used by handle_new_user and seed_demo_data)
-- ---------------------------------------------------------------------------

-- Invoker on purpose: it is only ever called from the definer functions below
-- (so it runs as their owner); nobody else may execute it.
create function public.insert_default_categories(p_user uuid)
returns void
language sql
security invoker
set search_path = ''
as $$
  insert into public.categories (user_id, name, kind, color, icon)
  values
    (p_user, 'Rent',          'fixed',    '#6366F1', 'home'),
    (p_user, 'Utilities',     'variable', '#0EA5E9', 'zap'),
    (p_user, 'Food',          'pocket',   '#F97316', 'utensils'),
    (p_user, 'Transport',     'pocket',   '#14B8A6', 'car'),
    (p_user, 'Shopping',      'pocket',   '#EC4899', 'shopping-bag'),
    (p_user, 'Entertainment', 'pocket',   '#A855F7', 'film'),
    (p_user, 'Health',        'pocket',   '#22C55E', 'heart-pulse'),
    (p_user, 'Other',         'pocket',   '#64748B', 'circle-ellipsis'),
    (p_user, 'Salary',        'income',   '#10B981', 'wallet')
  on conflict (user_id, lower(name)) do nothing;
$$;

-- ---------------------------------------------------------------------------
-- Sign-up: profile, budget settings and default categories
-- ---------------------------------------------------------------------------

-- Definer: fires as Supabase Auth's role, which has no rights on public.*.
create function public.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  insert into public.profiles (id, full_name)
  values (new.id, nullif(pg_catalog.btrim(new.raw_user_meta_data ->> 'full_name'), ''));

  insert into public.budget_settings
    (user_id, monthly_salary, fixed_items, variable_items, savings_mode, savings_value, emergency_fund)
  values (new.id, 0, '[]'::jsonb, '[]'::jsonb, 'percent', 20, 0);

  perform public.insert_default_categories(new.id);
  return new;
end
$$;

create trigger on_auth_user_created
  after insert on auth.users
  for each row execute function public.handle_new_user();

-- ---------------------------------------------------------------------------
-- Demo guard
-- ---------------------------------------------------------------------------

-- The shared demo account's credentials can't be changed and the account
-- can't be deleted, whoever asks (Auth API, dashboard, SQL).
--
-- Maintenance (service role or the postgres owner only): clear the flag,
-- do the change, then set it again, e.g.
--   update public.profiles set is_demo = false where id = '<demo uid>';
--   ... change the password / delete the user ...
--   update public.profiles set is_demo = true where id = '<demo uid>';
-- Users can't do this themselves: they hold no write grant on
-- profiles.is_demo (see 20261221000001_schema.sql). There is deliberately no
-- session-setting bypass, since any role can set a custom GUC.
--
-- Definer: fires as Supabase Auth's role, which can't read public.profiles.
create function public.guard_demo_user()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_blocked boolean;
begin
  if tg_op = 'DELETE' then
    v_blocked := true;
  else
    v_blocked := new.encrypted_password is distinct from old.encrypted_password
                 or new.email is distinct from old.email;
  end if;

  if v_blocked and exists (select 1 from public.profiles as p where p.id = old.id and p.is_demo) then
    raise exception 'demo account is read-only for credentials'
      using errcode = 'insufficient_privilege';
  end if;

  if tg_op = 'DELETE' then
    return old;
  end if;
  return new;
end
$$;

create trigger guard_demo_user
  before update of email, encrypted_password or delete on auth.users
  for each row execute function public.guard_demo_user();

-- ---------------------------------------------------------------------------
-- Month summary (the dashboard / analytics RPC)
-- ---------------------------------------------------------------------------

-- The caller's totals for the calendar month containing p_month, by
-- local_date (the user's time zone). Only live, approved transactions count.
-- by_category and by_day are expenses only; a transaction without a category
-- appears with category_id, name, color and kind all null. Amounts are
-- rupees (numeric), as stored.
create function public.get_month_summary(p_month date)
returns jsonb
language sql
stable
security invoker
set search_path = ''
as $$
  with bounds as (
    select
      pg_catalog.make_date(extract(year from p_month)::int, extract(month from p_month)::int, 1) as first_day
  ),
  tx as (
    select t.type, t.amount, t.local_date, t.category_id
    from public.transactions as t, bounds as b
    where t.user_id = (select auth.uid())
      and t.deleted_at is null
      and t.review_status = 'approved'
      and t.local_date >= b.first_day
      and t.local_date < (b.first_day + interval '1 month')::date
  ),
  totals as (
    select
      coalesce(sum(tx.amount) filter (where tx.type = 'income'), 0) as income,
      coalesce(sum(tx.amount) filter (where tx.type = 'expense'), 0) as expenses
    from tx
  ),
  by_category as (
    select s.category_id, c.name, c.color, c.kind, s.amount
    from (
      select tx.category_id, sum(tx.amount) as amount
      from tx
      where tx.type = 'expense'
      group by tx.category_id
    ) as s
    left join public.categories as c on c.id = s.category_id
  ),
  by_day as (
    select tx.local_date, sum(tx.amount) as amount
    from tx
    where tx.type = 'expense'
    group by tx.local_date
  )
  select jsonb_build_object(
    'income', totals.income,
    'expenses', totals.expenses,
    'net', totals.income - totals.expenses,
    'by_category', coalesce(
      (select jsonb_agg(
                jsonb_build_object(
                  'category_id', bc.category_id, 'name', bc.name, 'color', bc.color,
                  'kind', bc.kind, 'amount', bc.amount)
                order by bc.amount desc, bc.name)
       from by_category as bc),
      '[]'::jsonb),
    'by_day', coalesce(
      (select jsonb_agg(
                jsonb_build_object('date', bd.local_date, 'amount', bd.amount)
                order by bd.local_date)
       from by_day as bd),
      '[]'::jsonb)
  )
  from totals;
$$;

-- ---------------------------------------------------------------------------
-- Job: recurring transactions
-- ---------------------------------------------------------------------------

-- Posts every due occurrence up to p_until (inclusive) and end_date, and
-- moves next_date to the first occurrence after that. Returns rows inserted.
--
-- At most 400 occurrences (c_max_per_rule, more than a year of a daily rule)
-- are posted per rule per run; next_date is then left at the first occurrence
-- not yet posted, so later runs continue the backfill. Together with the
-- anchor_date >= 2000-01-01 check this keeps one user's rules from stalling
-- the shared job.
--
-- Occurrence n of a rule is anchor_date + n days / n weeks / n months; months
-- are always counted from anchor_date, and Postgres's date + 'n months'
-- clamps to the month's last day exactly like core's addMonthsClamped
-- (Jan 31 -> Feb 28 -> Mar 31 -> Apr 30, no drift).
--
-- Each occurrence is posted at 12:00 on its date in the owner's time zone,
-- so set_local_date() gives local_date = the occurrence date.
--
-- template keys: type ('expense'|'income'), amount (rupees, number), title,
-- and optional category_id, notes, payment_method. A category the user no
-- longer has becomes null. A rule whose template is invalid is skipped with
-- a warning; it does not stop the other rules.
create function public.process_recurring_rules(p_until date default current_date)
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
        else (extract(year from r.next_date)::int * 12 + extract(month from r.next_date)::int)
           - (extract(year from r.anchor_date)::int * 12 + extract(month from r.anchor_date)::int)
      end;

      loop
        v_occ := case r.frequency
          when 'daily' then r.anchor_date + v_n
          when 'weekly' then r.anchor_date + 7 * v_n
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
-- Job: month-end budget snapshot
-- ---------------------------------------------------------------------------

-- Upserts budget_history for every user for the month containing p_month:
-- { settings, income, expenses, by_category } with the same filters as
-- get_month_summary. Returns the number of users snapshotted.
create function public.snapshot_budget_month(p_month date)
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
        'monthly_salary', bs.monthly_salary,
        'fixed_items', bs.fixed_items,
        'variable_items', bs.variable_items,
        'savings_mode', bs.savings_mode,
        'savings_value', bs.savings_value,
        'emergency_fund', bs.emergency_fund),
      'income', coalesce(tot.income, 0),
      'expenses', coalesce(tot.expenses, 0),
      'by_category', coalesce(cat.items, '[]'::jsonb))
  from public.budget_settings as bs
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
-- Job: purge soft-deleted rows
-- ---------------------------------------------------------------------------

-- Hard-deletes transactions, tasks and notes soft-deleted more than
-- p_older_than ago. Returns the number of rows deleted.
create function public.purge_soft_deleted(p_older_than interval default '1 day')
returns integer
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_cutoff timestamptz;
  v_rows integer;
  v_total integer := 0;
begin
  if p_older_than is null or p_older_than < interval '0' then
    raise exception 'p_older_than must be a non-negative interval';
  end if;
  v_cutoff := pg_catalog.now() - p_older_than;

  delete from public.notes where deleted_at < v_cutoff;
  get diagnostics v_rows = row_count;
  v_total := v_total + v_rows;

  delete from public.tasks where deleted_at < v_cutoff;
  get diagnostics v_rows = row_count;
  v_total := v_total + v_rows;

  delete from public.transactions where deleted_at < v_cutoff;
  get diagnostics v_rows = row_count;
  v_total := v_total + v_rows;

  return v_total;
end
$$;

-- ---------------------------------------------------------------------------
-- Demo seed (design brief §5 sample data)
-- ---------------------------------------------------------------------------

-- Turns p_user into the demo account ("Aarav", is_demo = true) as of p_today.
--
-- Re-runnable and DESTRUCTIVE: every run first deletes the user's
-- transactions, recurring rules, tasks, notes and budget history, then writes
-- the sample data again (so a nightly re-seed resets the demo). Categories
-- are kept; the 9 defaults from sign-up are reused (re-created if missing).
--
-- Data: salary 85000 (income on the 1st), fixed Rent 22000 / Maid 4000 /
-- Insurance 2500, variable Electricity 2200 / Internet 1000, savings 20%,
-- emergency fund 50000; pocket expenses totalling 27100 before p_today and
-- 420 on p_today; 6 tasks over all statuses; 2 notes. The earlier expenses
-- are spread over the days of p_today's month before p_today; when p_today
-- is the 1st there are no such days and they fall in the previous month.
create function public.seed_demo_data(p_user uuid, p_today date)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_tz text;
  v_day integer;
  v_first date;
  v_now timestamptz;
  v_task_rent uuid;
begin
  if p_user is null or p_today is null then
    raise exception 'p_user and p_today must not be null';
  end if;

  select p.timezone into v_tz from public.profiles as p where p.id = p_user;
  if not found then
    raise exception 'seed_demo_data: no profile for user %', p_user;
  end if;

  v_day := extract(day from p_today)::int;
  v_first := p_today - (v_day - 1);
  v_now := (p_today + time '18:00') at time zone v_tz;

  update public.profiles set is_demo = true, full_name = 'Aarav' where id = p_user;

  delete from public.notes where user_id = p_user;
  delete from public.tasks where user_id = p_user;
  delete from public.transactions where user_id = p_user;
  delete from public.recurring_rules where user_id = p_user;
  delete from public.budget_history where user_id = p_user;

  perform public.insert_default_categories(p_user);

  insert into public.budget_settings
    (user_id, monthly_salary, fixed_items, variable_items, savings_mode, savings_value, emergency_fund)
  values (
    p_user,
    85000,
    '[{"name": "Rent", "amount": 22000}, {"name": "Maid", "amount": 4000}, {"name": "Insurance", "amount": 2500}]'::jsonb,
    '[{"name": "Electricity", "amount": 2200}, {"name": "Internet", "amount": 1000}]'::jsonb,
    'percent',
    20,
    50000
  )
  on conflict (user_id) do update set
    monthly_salary = excluded.monthly_salary,
    fixed_items = excluded.fixed_items,
    variable_items = excluded.variable_items,
    savings_mode = excluded.savings_mode,
    savings_value = excluded.savings_value,
    emergency_fund = excluded.emergency_fund;

  -- Salary on the 1st of the month.
  insert into public.transactions (user_id, category_id, type, amount, title, payment_method, occurred_at)
  select p_user, c.id, 'income', 85000, 'Salary', 'bank_transfer', (v_first + time '09:00') at time zone v_tz
  from public.categories as c
  where c.user_id = p_user and lower(c.name) = 'salary';

  -- Pocket spending before today: 27100 in all. days_ago is folded into the
  -- days of this month before p_today (1 .. v_day - 1) when there are any.
  insert into public.transactions (user_id, category_id, type, amount, title, payment_method, occurred_at)
  select
    p_user, c.id, 'expense', v.amount, v.title, v.method,
    ((p_today - case when v_day > 1 then 1 + (v.days_ago - 1) % (v_day - 1) else v.days_ago end)
      + v.at_time) at time zone v_tz
  from (values
    ('BigBasket groceries', 'Food',          4200.00, 20, time '10:30', 'upi'),
    ('Swiggy dinner',       'Food',           860.00, 18, time '21:15', 'upi'),
    ('Metro card recharge', 'Transport',     1500.00, 17, time '08:40', 'upi'),
    ('Myntra jacket',       'Shopping',      3499.00, 15, time '13:05', 'card'),
    ('Movie tickets',       'Entertainment',  980.00, 14, time '19:30', 'upi'),
    ('Pharmacy',            'Health',        1150.00, 12, time '11:20', 'cash'),
    ('Uber to airport',     'Transport',     1240.00, 10, time '05:45', 'upi'),
    ('Zomato lunch',        'Food',           640.00,  9, time '13:30', 'upi'),
    ('Amazon headphones',   'Shopping',      2999.00,  7, time '16:10', 'card'),
    ('Weekend groceries',   'Food',          3800.00,  5, time '10:00', 'upi'),
    ('Concert tickets',     'Entertainment', 2500.00,  4, time '20:00', 'card'),
    ('Doctor visit',        'Health',        1200.00,  3, time '17:30', 'upi'),
    ('Birthday gift',       'Other',         2532.00,  2, time '15:00', 'card')
  ) as v(title, category, amount, days_ago, at_time, method)
  join public.categories as c on c.user_id = p_user and lower(c.name) = lower(v.category);

  -- Today: 420.
  insert into public.transactions (user_id, category_id, type, amount, title, payment_method, occurred_at)
  select p_user, c.id, 'expense', v.amount, v.title, v.method, (p_today + v.at_time) at time zone v_tz
  from (values
    ('Chai and snacks', 'Food',      120.00, time '08:15', 'upi'),
    ('Auto rickshaw',   'Transport', 300.00, time '09:10', 'cash')
  ) as v(title, category, amount, at_time, method)
  join public.categories as c on c.user_id = p_user and lower(c.name) = lower(v.category);

  -- Tasks across every status.
  insert into public.tasks (user_id, title, status, priority, due_at, not_done_reason, completed_at, tags)
  values
    (p_user, 'Pay rent', 'todo', 'urgent',
       ((p_today + 3) + time '10:00') at time zone v_tz, null, null, '{bills}'),
    (p_user, 'Renew bike insurance', 'todo', 'high',
       ((p_today + 7) + time '18:00') at time zone v_tz, null, null, '{bills}'),
    (p_user, 'Plan weekend groceries', 'in_progress', 'medium',
       ((p_today + 1) + time '11:00') at time zone v_tz, null, null, '{home}'),
    (p_user, 'Compare broadband plans', 'in_progress', 'low',
       ((p_today + 5) + time '20:00') at time zone v_tz, null, null, '{bills}'),
    (p_user, 'File expense report', 'done', 'high',
       ((p_today - 2) + time '17:00') at time zone v_tz, null, v_now - interval '2 days', '{work}'),
    (p_user, 'Cancel unused gym membership', 'not_done', 'medium',
       ((p_today - 1) + time '12:00') at time zone v_tz,
       'Gym office was closed for the holidays', null, '{health}');

  select t.id into v_task_rent from public.tasks as t where t.user_id = p_user and t.title = 'Pay rent';

  insert into public.notes (user_id, task_id, title, body, is_pinned)
  values
    (p_user, null, 'December budget plan',
     'Keep pocket spending under 836 a day. Groceries twice a week, no more food delivery after the 25th.', true),
    (p_user, v_task_rent, 'Rent details',
     'Landlord UPI: rent is due by the 24th. Ask about the maintenance charge before paying.', false);
end
$$;

-- ---------------------------------------------------------------------------
-- Privileges
-- ---------------------------------------------------------------------------

revoke execute on function public.insert_default_categories(uuid)
  from public, anon, authenticated, service_role;
revoke execute on function public.handle_new_user()
  from public, anon, authenticated, service_role;
revoke execute on function public.guard_demo_user()
  from public, anon, authenticated, service_role;

revoke execute on function public.get_month_summary(date)
  from public, anon, service_role;
grant execute on function public.get_month_summary(date) to authenticated;

-- Jobs: run by pg_cron as the owner; the service role may run them by hand.
revoke execute on function public.process_recurring_rules(date)
  from public, anon, authenticated;
revoke execute on function public.snapshot_budget_month(date)
  from public, anon, authenticated;
revoke execute on function public.purge_soft_deleted(interval)
  from public, anon, authenticated;
grant execute on function public.process_recurring_rules(date) to service_role;
grant execute on function public.snapshot_budget_month(date) to service_role;
grant execute on function public.purge_soft_deleted(interval) to service_role;

revoke execute on function public.seed_demo_data(uuid, date)
  from public, anon, authenticated;
grant execute on function public.seed_demo_data(uuid, date) to service_role;
