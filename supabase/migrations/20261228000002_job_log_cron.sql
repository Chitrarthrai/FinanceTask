-- The job that runs every minute adds 1,440 rows a day to pg_cron's log. Keep a week.
select cron.unschedule(j.jobname) from cron.job as j where j.jobname = 'trim-job-log';
select cron.schedule('trim-job-log', '40 20 * * *', $$delete from cron.job_run_details where start_time < now() - interval '7 days'$$);
