-- FinanceTask v2 schema: types, tables, constraints, triggers, indexes, RLS,
-- and the private `receipts` storage bucket.
--
-- Conventions:
--   * Money is numeric(12,2); the api layer converts to integer paise.
--   * Every user-owned row cascades from auth.users, so deleting an account
--     deletes all of its data.
--   * References between user-owned rows are composite (id, user_id) foreign
--     keys, so a row can only point at a row of the same user (FK checks
--     bypass RLS, so RLS alone would not stop that).
--   * All functions here are security invoker with search_path = ''.

-- ---------------------------------------------------------------------------
-- Types
-- ---------------------------------------------------------------------------

create type public.tx_type as enum ('expense', 'income');
create type public.tx_source as enum ('manual', 'recurring', 'ai', 'shared_sms');
create type public.review_status as enum ('pending', 'approved', 'rejected');
create type public.category_kind as enum ('fixed', 'variable', 'pocket', 'income');
create type public.task_status as enum ('todo', 'in_progress', 'done', 'not_done');
create type public.task_priority as enum ('low', 'medium', 'high', 'urgent');
create type public.repeat_kind as enum ('none', 'daily', 'weekly', 'monthly');

-- ---------------------------------------------------------------------------
-- Shared trigger functions
-- ---------------------------------------------------------------------------

create function public.set_updated_at()
returns trigger
language plpgsql
security invoker
set search_path = ''
as $$
begin
  new.updated_at := pg_catalog.now();
  return new;
end
$$;

-- ---------------------------------------------------------------------------
-- Tables
-- ---------------------------------------------------------------------------

create table public.profiles (
  id uuid primary key references auth.users (id) on delete cascade,
  full_name text,
  avatar_url text,
  timezone text not null default 'Asia/Kolkata'
    -- pg_catalog.timezone() raises 'time zone "..." not recognized' for an
    -- unknown zone, so a bad zone fails here instead of in every later insert.
    constraint profiles_timezone_check
    check (pg_catalog.timezone(timezone, '2000-01-01 00:00:00+00'::timestamptz) is not null),
  currency text not null default 'INR' check (currency ~ '^[A-Z]{3}$'),
  is_demo boolean not null default false,
  quiet_hours jsonb,
  created_at timestamptz not null default now()
);

create table public.budget_settings (
  user_id uuid primary key references public.profiles (id) on delete cascade,
  monthly_salary numeric(12,2) not null default 0 check (monthly_salary >= 0),
  fixed_items jsonb not null default '[]'::jsonb check (jsonb_typeof(fixed_items) = 'array'),
  variable_items jsonb not null default '[]'::jsonb check (jsonb_typeof(variable_items) = 'array'),
  savings_mode text not null default 'percent' check (savings_mode in ('percent', 'amount')),
  savings_value numeric(12,2) not null default 0 check (savings_value >= 0),
  emergency_fund numeric(12,2) not null default 0 check (emergency_fund >= 0),
  updated_at timestamptz not null default now(),
  constraint budget_settings_savings_percent_check
    check (savings_mode <> 'percent' or savings_value <= 100)
);

create table public.budget_history (
  user_id uuid not null references auth.users (id) on delete cascade,
  month date not null check (extract(day from month) = 1),
  snapshot jsonb not null,
  created_at timestamptz not null default now(),
  primary key (user_id, month)
);

create table public.categories (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  name text not null check (btrim(name) <> ''),
  kind public.category_kind not null,
  color text,
  icon text,
  monthly_limit numeric(12,2) check (monthly_limit is null or monthly_limit >= 0),
  created_at timestamptz not null default now(),
  -- Target of the composite foreign keys below.
  constraint categories_id_user_key unique (id, user_id)
);

-- Ruling R3: an expression can't go in a UNIQUE table constraint.
create unique index categories_user_lower_name on public.categories (user_id, lower(name));

create table public.recurring_rules (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  template jsonb not null check (jsonb_typeof(template) = 'object'),
  frequency public.repeat_kind not null check (frequency <> 'none'),
  anchor_date date not null,
  next_date date not null,
  end_date date,
  active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint recurring_rules_id_user_key unique (id, user_id),
  -- anchor_date has a sane floor so a rule can't ask the recurring job to
  -- backfill centuries of occurrences (the job also caps each run per rule).
  constraint recurring_rules_dates_check
    check (
      anchor_date >= date '2000-01-01'
      and next_date >= anchor_date
      and (end_date is null or end_date >= anchor_date)
    )
);

create table public.transactions (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  category_id uuid,
  type public.tx_type not null,
  amount numeric(12,2) not null constraint transactions_amount_check check (amount > 0),
  title text not null,
  notes text,
  payment_method text,
  occurred_at timestamptz not null default now(),
  local_date date not null,  -- always set by set_local_date()
  source public.tx_source not null default 'manual',
  review_status public.review_status not null default 'approved',
  raw_text text,
  receipt_path text
    -- Object name inside the receipts bucket; must be in the owner's folder.
    constraint transactions_receipt_path_check
    check (receipt_path is null or starts_with(receipt_path, user_id::text || '/')),
  recurring_rule_id uuid,
  deleted_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint transactions_category_fkey
    foreign key (category_id, user_id) references public.categories (id, user_id)
    on delete set null (category_id),
  constraint transactions_recurring_rule_fkey
    foreign key (recurring_rule_id, user_id) references public.recurring_rules (id, user_id)
    on delete set null (recurring_rule_id),
  -- One occurrence per rule per day. user_id leads the key so another user's
  -- insert can never hit this index (which would reveal that a row exists);
  -- it gets the foreign key error instead.
  constraint transactions_recurring_rule_local_date_key unique (user_id, recurring_rule_id, local_date)
);

create table public.tasks (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  category_id uuid,
  title text not null check (btrim(title) <> ''),
  description text,
  status public.task_status not null default 'todo',
  priority public.task_priority not null default 'medium',
  due_at timestamptz,
  remind_minutes_before integer check (remind_minutes_before is null or remind_minutes_before >= 0),
  repeat public.repeat_kind not null default 'none',
  tags text[] not null default '{}',
  not_done_reason text,
  completed_at timestamptz,
  deleted_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint tasks_id_user_key unique (id, user_id),
  constraint tasks_category_fkey
    foreign key (category_id, user_id) references public.categories (id, user_id)
    on delete set null (category_id),
  constraint tasks_not_done_reason_check
    check (status <> 'not_done' or (not_done_reason is not null and btrim(not_done_reason) <> ''))
);

create table public.notes (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  task_id uuid,
  title text not null default '',
  body text not null default '',
  is_pinned boolean not null default false,
  deleted_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint notes_task_fkey
    foreign key (task_id, user_id) references public.tasks (id, user_id)
    on delete set null (task_id)
);

create table public.push_tokens (
  token text primary key check (btrim(token) <> ''),
  user_id uuid not null references auth.users (id) on delete cascade,
  platform text not null check (platform in ('ios', 'android', 'web')),
  updated_at timestamptz not null default now()
);

-- Written by server-side functions; users may read them and mark them read.
create table public.notifications (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  kind text not null,
  dedupe_key text not null,
  payload jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now(),
  read_at timestamptz,
  constraint notifications_user_dedupe_key unique (user_id, dedupe_key)
);

-- Per-day AI call counter. Written by server-side functions only.
create table public.ai_usage (
  user_id uuid not null references auth.users (id) on delete cascade,
  day date not null,
  count integer not null default 0 check (count >= 0),
  primary key (user_id, day)
);

-- ---------------------------------------------------------------------------
-- Triggers
-- ---------------------------------------------------------------------------

-- local_date is the calendar day of occurred_at in the owner's profile time
-- zone (Asia/Kolkata if there is no profile yet). It also fires when a client
-- writes local_date directly, so it can never disagree with occurred_at.
create function public.set_local_date()
returns trigger
language plpgsql
security invoker
set search_path = ''
as $$
declare
  v_timezone text;
begin
  select p.timezone into v_timezone
  from public.profiles as p
  where p.id = new.user_id;

  new.local_date := (new.occurred_at at time zone coalesce(v_timezone, 'Asia/Kolkata'))::date;
  return new;
end
$$;

create trigger transactions_set_local_date
  before insert or update of occurred_at, local_date on public.transactions
  for each row execute function public.set_local_date();

create trigger budget_settings_set_updated_at
  before update on public.budget_settings
  for each row execute function public.set_updated_at();
create trigger recurring_rules_set_updated_at
  before update on public.recurring_rules
  for each row execute function public.set_updated_at();
create trigger transactions_set_updated_at
  before update on public.transactions
  for each row execute function public.set_updated_at();
create trigger tasks_set_updated_at
  before update on public.tasks
  for each row execute function public.set_updated_at();
create trigger notes_set_updated_at
  before update on public.notes
  for each row execute function public.set_updated_at();
create trigger push_tokens_set_updated_at
  before update on public.push_tokens
  for each row execute function public.set_updated_at();

-- ---------------------------------------------------------------------------
-- Indexes
-- ---------------------------------------------------------------------------

create index transactions_user_local_date on public.transactions (user_id, local_date)
  where deleted_at is null;
create index transactions_category_id on public.transactions (category_id);
create index tasks_user_due_at on public.tasks (user_id, due_at);
create index tasks_category_id on public.tasks (category_id);
create index notes_user_updated_at on public.notes (user_id, updated_at);
create index notes_task_id on public.notes (task_id);
create index push_tokens_user_id on public.push_tokens (user_id);

-- ---------------------------------------------------------------------------
-- Privileges
-- ---------------------------------------------------------------------------

-- Signed-out clients get nothing (RLS would return no rows anyway).
revoke all on
  public.profiles, public.budget_settings, public.budget_history, public.categories,
  public.recurring_rules, public.transactions, public.tasks, public.notes,
  public.push_tokens, public.notifications, public.ai_usage
from anon;

-- TRUNCATE bypasses RLS, so no API role may use it on any table (the
-- default-privileges line covers tables added by later migrations).
revoke truncate on all tables in schema public from authenticated, anon;
alter default privileges in schema public revoke truncate on tables from authenticated, anon;

-- Profiles are created by handle_new_user (20261221000002_functions.sql), so
-- users can't insert them. is_demo is set by the service role only (the demo
-- guard depends on it). Profiles can't be deleted by users either (see the
-- profiles policies).
revoke insert, update, delete on public.profiles from authenticated;
grant update (full_name, avatar_url, timezone, currency, quiet_hours) on public.profiles to authenticated;

-- Server-written tables: users read; notifications can only be marked read
-- or dismissed.
revoke insert, update, delete on public.ai_usage from authenticated;
revoke insert, update on public.notifications from authenticated;
grant update (read_at) on public.notifications to authenticated;

-- ---------------------------------------------------------------------------
-- Row level security
-- ---------------------------------------------------------------------------

alter table public.profiles enable row level security;
alter table public.budget_settings enable row level security;
alter table public.budget_history enable row level security;
alter table public.categories enable row level security;
alter table public.recurring_rules enable row level security;
alter table public.transactions enable row level security;
alter table public.tasks enable row level security;
alter table public.notes enable row level security;
alter table public.push_tokens enable row level security;
alter table public.notifications enable row level security;
alter table public.ai_usage enable row level security;

-- profiles: keyed by id
create policy profiles_select on public.profiles for select to authenticated
  using (id = (select auth.uid()));
create policy profiles_update on public.profiles for update to authenticated
  using (id = (select auth.uid())) with check (id = (select auth.uid()));
-- No insert or delete policy (and no such grants, above): the sign-up trigger
-- creates the profile, and deleting and re-inserting one would reset is_demo
-- to false. Accounts are deleted via auth.users, which cascades.

-- Owner-only select/insert/update/delete on every fully user-writable table.
do $$
declare
  t text;
begin
  foreach t in array array[
    'budget_settings', 'budget_history', 'categories', 'recurring_rules',
    'transactions', 'tasks', 'notes', 'push_tokens'
  ] loop
    execute format(
      'create policy %1$I on public.%2$I for select to authenticated using (user_id = (select auth.uid()))',
      t || '_select', t);
    execute format(
      'create policy %1$I on public.%2$I for insert to authenticated with check (user_id = (select auth.uid()))',
      t || '_insert', t);
    execute format(
      'create policy %1$I on public.%2$I for update to authenticated '
      'using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()))',
      t || '_update', t);
    execute format(
      'create policy %1$I on public.%2$I for delete to authenticated using (user_id = (select auth.uid()))',
      t || '_delete', t);
  end loop;
end
$$;

-- notifications: read, mark read (column grant limits it to read_at), dismiss.
create policy notifications_select on public.notifications for select to authenticated
  using (user_id = (select auth.uid()));
create policy notifications_update on public.notifications for update to authenticated
  using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));
create policy notifications_delete on public.notifications for delete to authenticated
  using (user_id = (select auth.uid()));

-- ai_usage: read only.
create policy ai_usage_select on public.ai_usage for select to authenticated
  using (user_id = (select auth.uid()));

-- ---------------------------------------------------------------------------
-- Storage: private receipts bucket, one folder per user (<uid>/<file>)
-- ---------------------------------------------------------------------------

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values (
  'receipts', 'receipts', false, 5242880,
  array['image/jpeg', 'image/png', 'image/webp', 'image/heic', 'application/pdf']
)
on conflict (id) do update
  set public = false,
      file_size_limit = excluded.file_size_limit,
      allowed_mime_types = excluded.allowed_mime_types;

create policy receipts_insert on storage.objects for insert to authenticated
  with check (
    bucket_id = 'receipts'
    and (storage.foldername(name))[1] = (select auth.uid())::text
  );
create policy receipts_select on storage.objects for select to authenticated
  using (
    bucket_id = 'receipts'
    and (storage.foldername(name))[1] = (select auth.uid())::text
  );
create policy receipts_delete on storage.objects for delete to authenticated
  using (
    bucket_id = 'receipts'
    and (storage.foldername(name))[1] = (select auth.uid())::text
  );
