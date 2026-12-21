-- FinanceTask v2 scheduled jobs (pg_cron). Hosted Supabase only: the PGlite
-- test harness skips files named *_cron*, and functions.test.ts applies this
-- file against a small pg_cron stub to check it.
--
-- pg_cron runs jobs in UTC (cron.timezone defaults to GMT) as the role that
-- scheduled them (postgres, the owner of the job functions).
--
-- Re-runnable: our jobs are unscheduled by name first, so applying this file
-- again never leaves duplicates. (cron.schedule with an existing job name also
-- updates that job in place on pg_cron >= 1.3.)

create extension if not exists pg_cron;

select cron.unschedule(j.jobname)
from cron.job as j
where j.jobname in ('process-recurring-rules', 'purge-soft-deleted', 'snapshot-budget-month');

-- 00:05 UTC daily (05:35 IST): post recurring transactions due up to today.
select cron.schedule(
  'process-recurring-rules',
  '5 0 * * *',
  $$select public.process_recurring_rules()$$
);

-- 03:00 UTC daily: hard-delete rows soft-deleted more than a day ago.
select cron.schedule(
  'purge-soft-deleted',
  '0 3 * * *',
  $$select public.purge_soft_deleted()$$
);

-- 00:10 UTC on the 1st: snapshot the month that just ended.
select cron.schedule(
  'snapshot-budget-month',
  '10 0 1 * *',
  $$select public.snapshot_budget_month(date_trunc('month', now())::date - 1)$$
);
