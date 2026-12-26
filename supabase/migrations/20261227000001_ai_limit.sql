-- How many AI requests an account may make in a day: 30, and 5 for the demo
-- account, which all its visitors share. Only the `ai` Edge Function counts
-- them (service role); people can only read their own row of ai_usage.

create function public.claim_ai_request(p_user uuid)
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
  select case when p.is_demo then 5 else 30 end, (now() at time zone p.timezone)::date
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

-- A request the AI service never answered doesn't count.
create function public.return_ai_request(p_user uuid)
returns void
language sql
security invoker
set search_path = ''
as $$
  update public.ai_usage as u set count = greatest(u.count - 1, 0)
  from public.profiles as p
  where p.id = p_user and u.user_id = p_user and u.day = (now() at time zone p.timezone)::date;
$$;

revoke execute on function public.claim_ai_request(uuid) from public, anon, authenticated;
revoke execute on function public.return_ai_request(uuid) from public, anon, authenticated;
grant execute on function public.claim_ai_request(uuid) to service_role;
grant execute on function public.return_ai_request(uuid) to service_role;
