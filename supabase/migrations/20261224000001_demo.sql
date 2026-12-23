-- The demo account: a richer month taken from the Orbit Ink design, five
-- earlier months to compare with, and a reset that undoes everything a visitor
-- changed. 20261224000002_demo_cron.sql runs the reset every night.

-- Turns p_user into the demo account ("Aarav", is_demo = true) as of p_today.
--
-- Re-runnable and DESTRUCTIVE: it deletes the user's transactions, recurring
-- rules, categories, tasks, notes and budget history, then writes them again.
--
-- On 21 December the numbers equal the design's: 27,520 of 36,300 spent, each
-- day and each category included. On any other day the same month plays up to
-- p_today, so the demo is always partly through a believable month. Whatever
-- the date, 420 is spent today, just after midnight, so that nothing is ever
-- dated later than the nightly reset.
create or replace function public.seed_demo_data(p_user uuid, p_today date)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  c_tz constant text := 'Asia/Kolkata';
  c_months constant integer := 5;  -- earlier months
  v_first date;
  v_task_trip uuid;
begin
  if p_user is null or p_today is null then
    raise exception 'p_user and p_today must not be null';
  end if;
  v_first := p_today - (extract(day from p_today)::int - 1);

  update public.profiles
  set is_demo = true, full_name = 'Aarav', avatar_url = null, timezone = c_tz, currency = 'INR', quiet_hours = null
  where id = p_user;
  if not found then
    raise exception 'seed_demo_data: no profile for user %', p_user;
  end if;

  delete from public.notes where user_id = p_user;
  delete from public.tasks where user_id = p_user;
  delete from public.transactions where user_id = p_user;
  delete from public.recurring_rules where user_id = p_user;
  delete from public.budget_history where user_id = p_user;
  delete from public.categories where user_id = p_user;

  insert into public.categories (user_id, name, kind, color, icon, monthly_limit)
  values
    (p_user, 'Rent',        'fixed',    '#6366F1', 'home',            null),
    (p_user, 'Maid',        'fixed',    '#64748B', 'user',            null),
    (p_user, 'Insurance',   'fixed',    '#22C55E', 'shield',          null),
    (p_user, 'Electricity', 'variable', '#0EA5E9', 'zap',             2200),
    (p_user, 'Internet',    'variable', '#14B8A6', 'wifi',            1000),
    (p_user, 'Food',        'pocket',   '#F97316', 'utensils',        6000),
    (p_user, 'Other',       'pocket',   '#64748B', 'circle-ellipsis', 6000),
    (p_user, 'Fun',         'pocket',   '#A855F7', 'film',            5000),
    (p_user, 'Shopping',    'pocket',   '#EC4899', 'shopping-bag',    4000),
    (p_user, 'Groceries',   'pocket',   '#6366F1', 'shopping-cart',   5000),
    (p_user, 'Transport',   'pocket',   '#14B8A6', 'car',             3000),
    (p_user, 'Bills',       'pocket',   '#0EA5E9', 'receipt',         2500),
    (p_user, 'Health',      'pocket',   '#22C55E', 'heart-pulse',     3000),
    (p_user, 'Salary',      'income',   '#10B981', 'wallet',          null);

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

  -- Monthly payments. Those on the 1st are already in when p_today is the 1st;
  -- a later one due today is left for process_recurring_rules, so next_date is
  -- always the first date that has not been written below.
  insert into public.recurring_rules (user_id, template, frequency, anchor_date, next_date)
  select
    p_user,
    jsonb_build_object('type', v.type, 'amount', v.amount, 'title', v.title, 'category_id', c.id,
                       'payment_method', v.method, 'notes', null),
    'monthly',
    (v_first - pg_catalog.make_interval(months => c_months))::date + v.day - 1,
    case when v.day = 1 or v_first + v.day - 1 < p_today
      then (v_first + interval '1 month')::date + v.day - 1
      else v_first + v.day - 1 end
  from (values
    ('income',  'Salary · Acme Labs', 'Salary',    85000.00,  1, 'bank_transfer'),
    ('expense', 'Rent',               'Rent',      22000.00,  1, 'bank_transfer'),
    ('expense', 'Maid',               'Maid',       4000.00,  1, 'upi'),
    ('expense', 'Insurance',          'Insurance',  2500.00,  1, 'bank_transfer'),
    ('expense', 'Airtel recharge',    'Bills',       299.00, 19, 'upi'),
    ('expense', 'Internet',           'Internet',   1000.00, 28, 'upi')
  ) as v(type, title, category, amount, day, method)
  join public.categories as c on c.user_id = p_user and c.name = v.category;

  insert into public.transactions
    (user_id, category_id, type, amount, title, payment_method, occurred_at, source, recurring_rule_id)
  select
    p_user, (r.template ->> 'category_id')::uuid, (r.template ->> 'type')::public.tx_type,
    (r.template ->> 'amount')::numeric, r.template ->> 'title', r.template ->> 'payment_method',
    (d.day + case when d.day = p_today then time '00:05' else time '12:00' end) at time zone c_tz,
    'recurring', r.id
  from public.recurring_rules as r
  cross join lateral (
    select (r.anchor_date + pg_catalog.make_interval(months => m))::date as day
    from pg_catalog.generate_series(0, c_months) as m
  ) as d
  where r.user_id = p_user and d.day < r.next_date;

  -- One month of spending, played up to yesterday. Earlier months repeat it in
  -- full, each category scaled so that last month compares as in the design.
  insert into public.transactions
    (user_id, category_id, type, amount, title, payment_method, occurred_at, source)
  select
    p_user, c.id, 'expense',
    case when m.back = 0 then v.amount else pg_catalog.round(v.amount * m.scale * case v.category
      when 'Food' then 0.77 when 'Fun' then 0.89 when 'Shopping' then 1.25 when 'Transport' then 1.05 else 0.93 end) end,
    v.title, v.method, (d.day + v.at_time) at time zone c_tz, v.source::public.tx_source
  from (values
    ( 1, 'DMart groceries',         'Groceries',   1100.00, time '10:30', 'upi',  'manual'),
    ( 1, 'Zomato · dinner',         'Food',         320.00, time '20:40', 'upi',  'shared_sms'),
    ( 1, 'Metro card recharge',     'Transport',    230.00, time '08:40', 'upi',  'manual'),
    ( 2, 'Jio recharge',            'Bills',        349.00, time '11:05', 'upi',  'manual'),
    ( 2, 'Swiggy · lunch',          'Food',         281.00, time '13:20', 'upi',  'shared_sms'),
    ( 2, 'Laundry',                 'Other',        190.00, time '18:10', 'cash', 'manual'),
    ( 3, 'Swiggy · dinner',         'Food',         410.00, time '20:14', 'upi',  'shared_sms'),
    ( 3, 'Decathlon',               'Shopping',     730.00, time '17:30', 'card', 'manual'),
    ( 4, 'Chai & snacks',           'Food',         120.00, time '16:45', 'cash', 'manual'),
    ( 4, 'Auto to office',          'Transport',    180.00, time '09:10', 'cash', 'manual'),
    ( 4, 'Haircut',                 'Other',        240.00, time '19:00', 'upi',  'manual'),
    ( 5, 'Bowling with friends',    'Fun',         1400.00, time '19:30', 'card', 'manual'),
    ( 5, 'Zomato · biryani',        'Food',         410.00, time '22:05', 'upi',  'shared_sms'),
    ( 6, 'Birthday gift for Riya',  'Other',       2200.00, time '15:00', 'card', 'manual'),
    ( 6, 'Stand-up show',           'Fun',          700.00, time '20:00', 'upi',  'manual'),
    ( 7, 'Doctor visit',            'Health',       900.00, time '17:30', 'upi',  'manual'),
    ( 7, 'Swiggy · brunch',         'Food',         380.00, time '11:15', 'upi',  'shared_sms'),
    ( 8, 'Vegetables',              'Groceries',    214.00, time '18:40', 'cash', 'manual'),
    ( 8, 'Water cans',              'Bills',        160.00, time '09:00', 'cash', 'manual'),
    ( 8, 'Zomato · lunch',          'Food',         286.00, time '13:30', 'upi',  'shared_sms'),
    ( 9, 'Gas cylinder',            'Bills',        905.00, time '10:20', 'upi',  'manual'),
    ( 9, 'Chai & samosa',           'Food',         100.00, time '17:10', 'cash', 'manual'),
    (10, 'Tailor',                  'Other',        620.00, time '12:30', 'cash', 'manual'),
    (10, 'Uber to office',          'Transport',    260.00, time '09:05', 'upi',  'manual'),
    (11, 'Myntra · shirt',          'Shopping',     790.00, time '21:30', 'card', 'manual'),
    (11, 'Swiggy · dinner',         'Food',         300.00, time '20:50', 'upi',  'shared_sms'),
    (12, 'Amazon · headphones',     'Shopping',    1920.00, time '16:10', 'card', 'ai'),
    (12, 'Auto rickshaw',           'Transport',    130.00, time '18:20', 'cash', 'manual'),
    (13, 'Concert tickets',         'Fun',         1801.00, time '12:00', 'card', 'manual'),
    (13, 'Donation',                'Other',        642.00, time '10:15', 'upi',  'manual'),
    (13, 'Zomato · dinner',         'Food',         408.00, time '21:40', 'upi',  'shared_sms'),
    (14, 'Milk & newspaper',        'Bills',        435.00, time '08:00', 'cash', 'manual'),
    (14, 'Swiggy · lunch',          'Food',         295.00, time '13:10', 'upi',  'shared_sms'),
    (15, 'Blood test',              'Health',       650.00, time '08:30', 'upi',  'manual'),
    (15, 'Lunch with team',         'Food',         260.00, time '13:45', 'upi',  'manual'),
    (16, 'Plumber',                 'Other',        750.00, time '11:30', 'cash', 'manual'),
    (16, 'Fruit',                   'Groceries',    300.00, time '18:30', 'cash', 'manual'),
    (16, 'Chai & biscuits',         'Food',         140.00, time '17:00', 'cash', 'manual'),
    (17, 'Swiggy · dinner',         'Food',         280.00, time '20:30', 'upi',  'shared_sms'),
    (17, 'Ola to Koramangala',      'Transport',    200.00, time '19:10', 'upi',  'manual'),
    (17, 'Chai & biscuits',         'Food',          70.00, time '16:50', 'cash', 'manual'),
    (17, 'Pharmacy',                'Health',        50.00, time '18:00', 'cash', 'manual'),
    (18, 'Dinner with Kabir',       'Food',         580.00, time '21:00', 'card', 'manual'),
    (18, 'Phone cover',             'Other',        300.00, time '14:00', 'upi',  'manual'),
    (18, 'Pharmacy',                'Health',       250.00, time '18:15', 'upi',  'manual'),
    (18, 'Uber home',               'Transport',    230.00, time '22:10', 'upi',  'manual'),
    (19, 'Petrol',                  'Transport',    900.00, time '10:00', 'card', 'manual'),
    (19, 'Movie · PVR',             'Fun',          699.00, time '18:45', 'upi',  'ai'),
    (20, 'Swiggy · dinner',         'Food',         450.00, time '20:42', 'upi',  'shared_sms'),
    (20, 'BigBasket',               'Groceries',   1286.00, time '18:10', 'card', 'shared_sms'),
    (21, 'Chai & samosa',           'Food',          70.00, time '11:20', 'cash', 'manual'),
    (21, 'Uber to office',          'Transport',    350.00, time '09:05', 'upi',  'manual'),
    (22, 'Zomato · lunch',          'Food',         260.00, time '13:15', 'upi',  'shared_sms'),
    (22, 'Auto rickshaw',           'Transport',    150.00, time '18:30', 'cash', 'manual'),
    (23, 'BigBasket',               'Groceries',    980.00, time '19:20', 'card', 'shared_sms'),
    (24, 'Swiggy · dinner',         'Food',         420.00, time '20:35', 'upi',  'shared_sms'),
    (24, 'Gift for Maa',            'Other',        500.00, time '16:00', 'upi',  'manual'),
    (25, 'Movie · PVR',             'Fun',          350.00, time '18:45', 'upi',  'manual'),
    (26, 'Petrol',                  'Transport',    450.00, time '10:00', 'card', 'manual'),
    (27, 'Pharmacy',                'Health',       220.00, time '18:00', 'upi',  'manual'),
    (27, 'Zomato · dinner',         'Food',         310.00, time '21:10', 'upi',  'shared_sms'),
    (28, 'Zudio',                   'Shopping',     540.00, time '17:40', 'card', 'manual'),
    (29, 'Vegetables',              'Groceries',    260.00, time '18:40', 'cash', 'manual'),
    (30, 'Uber to office',          'Transport',    280.00, time '09:05', 'upi',  'manual'),
    (30, 'Chai & snacks',           'Food',          90.00, time '16:45', 'cash', 'manual'),
    (31, 'Swiggy · dinner',         'Food',         380.00, time '20:30', 'upi',  'shared_sms')
  ) as v(day, title, category, amount, at_time, method, source)
  cross join (values (0, 1.0), (1, 1.0), (2, 0.94), (3, 1.12), (4, 0.9), (5, 1.03)) as m(back, scale)
  cross join lateral (
    select (v_first - pg_catalog.make_interval(months => m.back))::date + v.day - 1 as day
  ) as d
  join public.categories as c on c.user_id = p_user and c.name = v.category
  where case when m.back = 0
    then d.day < p_today
    else d.day < (v_first - pg_catalog.make_interval(months => m.back - 1))::date  -- no 31st in a short month
  end;

  -- The electricity bill arrives on the 10th.
  insert into public.transactions (user_id, category_id, type, amount, title, payment_method, occurred_at)
  select p_user, c.id, 'expense', 1440 + 90 * m, 'Electricity bill', 'upi',
         (d.day + time '12:30') at time zone c_tz
  from pg_catalog.generate_series(0, c_months) as m
  cross join lateral (select (v_first - pg_catalog.make_interval(months => m))::date + 9 as day) as d
  join public.categories as c on c.user_id = p_user and c.name = 'Electricity'
  where d.day < p_today;

  -- Today: 420, just after midnight.
  insert into public.transactions (user_id, category_id, type, amount, title, payment_method, occurred_at)
  select p_user, c.id, 'expense', v.amount, v.title, v.method, (p_today + v.at_time) at time zone c_tz
  from (values
    ('Chai & samosa', 'Food',       70.00, time '00:20', 'cash'),
    ('Uber home',     'Transport', 350.00, time '00:40', 'upi')
  ) as v(title, category, amount, at_time, method)
  join public.categories as c on c.user_id = p_user and c.name = v.category;

  -- Waiting in Review. These count nowhere until they are approved.
  insert into public.transactions
    (user_id, category_id, type, amount, title, payment_method, occurred_at, source, review_status, raw_text)
  select p_user, c.id, 'expense', v.amount, v.title, 'upi', v.at at time zone c_tz, v.source::public.tx_source, 'pending', v.raw
  from (values
    ('Swiggy', 'Food', 450.00, p_today - 3 + time '20:14', 'shared_sms',
     'HDFC Bank: Rs 450.00 debited from a/c **1234 on ' || pg_catalog.to_char(p_today - 3, 'DD-Mon') || ' to VPA swiggy@icici.'),
    ('Zomato · lunch', 'Food', 250.00, p_today - 1 + time '13:15', 'ai', 'Add 250 for Zomato lunch today')
  ) as v(title, category, amount, at, source, raw)
  join public.categories as c on c.user_id = p_user and c.name = v.category;

  insert into public.tasks
    (user_id, category_id, title, description, status, priority, due_at, remind_minutes_before, repeat, not_done_reason, completed_at, tags)
  select
    p_user, c.id, v.title, v.description, v.status::public.task_status, v.priority::public.task_priority,
    v.due at time zone c_tz, v.remind, v.repeat::public.repeat_kind, v.reason, v.done at time zone c_tz, v.tags::text[]
  from (values
    ('Book Goa flights', null, 'todo', 'high', p_today + 7 + time '09:00', null, 'none', null, null, '{goa}', null),
    ('Call landlord about deposit', 'Ask when the deposit comes back.', 'todo', 'medium', p_today + 4 + time '11:00', null, 'none', null, null, '{home}', null),
    ('Plan Goa trip budget', null, 'todo', 'low', null::timestamp, null, 'none', null, null, '{goa}', null),
    ('Book dentist', null, 'todo', 'high', p_today - 2 + time '17:00', null, 'none', null, null, '{health}', 'Health'),
    ('Renew bike insurance', 'Compare two quotes first.', 'in_progress', 'urgent', p_today + 2 + time '10:00', 60, 'none', null, null, '{bike,insurance}', 'Bills'),
    ('Pay electricity bill', null, 'in_progress', 'high', p_today + time '18:00', 60, 'monthly', null, null, '{bills}', 'Electricity'),
    ('File Q3 freelance invoice', null, 'done', 'medium', p_today - 3 + time '17:00', null, 'none', null, p_today - 3 + time '16:20', '{work}', null),
    ('Water plants', null, 'done', 'low', p_today + time '08:00', null, 'daily', null, p_today + time '00:30', '{home}', null),
    ('Gym · leg day', null, 'not_done', 'low', p_today - 1 + time '07:00', null, 'none', 'No time', null, '{health}', 'Health')
  ) as v(title, description, status, priority, due, remind, repeat, reason, done, tags, category)
  left join public.categories as c on c.user_id = p_user and c.name = v.category;

  select t.id into v_task_trip from public.tasks as t where t.user_id = p_user and t.title = 'Plan Goa trip budget';

  insert into public.notes (user_id, task_id, title, body, is_pinned, created_at, updated_at)
  select p_user, v.task_id, v.title, v.body, v.pinned, v.at at time zone c_tz, v.at at time zone c_tz
  from (values
    ('Goa trip', v_task_trip,
     E'Going with Riya and Kabir for a long weekend. Budget around ₹18,000 including flights.\n\nStill to sort: book flights before prices jump, ask Kabir about the villa deposit, renew travel insurance, buy sunscreen.',
     true, p_today + time '00:10'),
    ('Salary negotiation', null::uuid,
     E'Points for the March review:\n- shipped the billing rewrite\n- took over on-call for the team\n- market range from two recruiters',
     true, p_today - 3 + time '21:12'),
    ('Bike service log', null,
     E'Last service at 8,400 km. Next one at 11,000 km.\nFront brake pads changed, chain cleaned.',
     false, p_today - 9 + time '18:05'),
    ('Gift ideas', null, E'Mom: shawl\nDad: Kindle\nRiya: concert tickets', false, p_today - 19 + time '10:40')
  ) as v(title, task_id, body, pinned, at);
end
$$;

-- Resets every demo account to "today" in India. Returns how many it reset.
create function public.reset_demo_accounts(p_now timestamptz default now())
returns integer
language plpgsql
security definer
set search_path = ''
as $$
declare
  r record;
  v_total integer := 0;
begin
  for r in select p.id from public.profiles as p where p.is_demo loop
    perform public.seed_demo_data(r.id, (p_now at time zone 'Asia/Kolkata')::date);
    v_total := v_total + 1;
  end loop;
  return v_total;
end
$$;

revoke execute on function public.reset_demo_accounts(timestamptz) from public, anon, authenticated;
grant execute on function public.reset_demo_accounts(timestamptz) to service_role;
