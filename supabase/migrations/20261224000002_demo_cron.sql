-- Nightly demo reset (pg_cron, hosted Supabase only; see 20261221000003_cron.sql).
-- Re-runnable: the job is unscheduled by name first.

select cron.unschedule(j.jobname)
from cron.job as j
where j.jobname = 'reset-demo-accounts';

-- 19:30 UTC daily is 01:00 in India, after the demo's last entry for the day (00:40).
select cron.schedule(
  'reset-demo-accounts',
  '30 19 * * *',
  $$select public.reset_demo_accounts()$$
);

-- Don't wait for tonight.
select public.reset_demo_accounts();
