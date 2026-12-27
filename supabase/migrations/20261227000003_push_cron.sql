-- Calls the `push` Edge Function every minute, if any browser wants to hear
-- something (hosted Supabase only; see 20261221000003_cron.sql).
-- Re-runnable: the job is unscheduled by name first.

create extension if not exists pg_net;

-- A password only this database and the function's check below know. Made here,
-- so it is never in the code, in a terminal or on anyone's computer.
select vault.create_secret(encode(extensions.gen_random_bytes(32), 'hex'), 'push_key')
where not exists (select 1 from vault.secrets where name = 'push_key');

create or replace function public.is_push_key(p_key text)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (select 1 from vault.decrypted_secrets as s where s.name = 'push_key' and s.decrypted_secret = p_key);
$$;
revoke execute on function public.is_push_key(text) from public, anon, authenticated;
grant execute on function public.is_push_key(text) to service_role;

select cron.unschedule(j.jobname) from cron.job as j where j.jobname = 'send-pushes';
select cron.schedule(
  'send-pushes',
  '* * * * *',
  $$select net.http_post(
      url := 'https://evgxhjxftmpadnnvcvjt.supabase.co/functions/v1/push',
      headers := jsonb_build_object('content-type', 'application/json', 'x-push-key', (select s.decrypted_secret from vault.decrypted_secrets as s where s.name = 'push_key')),
      body := '{}'::jsonb, timeout_milliseconds := 20000)
    where exists (select 1 from public.push_tokens where platform = 'web')$$
);
