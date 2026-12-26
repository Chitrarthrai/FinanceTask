-- A user deletes their own account. Everything they own goes with the auth row
-- (every table cascades from it). The demo account is refused by guard_demo_user.
-- Files in storage are removed by the app, with the user's own rights.
create function public.delete_own_account()
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_user uuid := (select auth.uid());
begin
  if v_user is null then
    raise exception 'not_signed_in' using errcode = 'insufficient_privilege';
  end if;
  delete from auth.users where id = v_user;
end
$$;

revoke all on function public.delete_own_account() from public, anon, service_role;
grant execute on function public.delete_own_account() to authenticated;
