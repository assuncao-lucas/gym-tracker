-- "Delete my account" in Settings: the signed-in account deletes itself. Deleting the auth user
-- cascades to its profile and to every row of the sync tables (their user_id references
-- auth.users with on delete cascade). The data on the phone stays.
--
-- The admin cannot delete itself this way (that would leave nobody to approve sign-ups); do it in
-- the dashboard if ever needed.

create or replace function public.delete_my_account()
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  if auth.uid() is null then
    raise exception 'not signed in' using errcode = '42501';
  end if;
  if exists (select 1 from public.profiles where user_id = auth.uid() and is_admin) then
    raise exception 'the admin account cannot delete itself here' using errcode = '42501';
  end if;
  delete from auth.users where id = auth.uid();
end;
$$;

revoke execute on function public.delete_my_account() from public, anon;
grant execute on function public.delete_my_account() to authenticated;
