-- The admin's account list counts workouts (finished ones) in the last 7 days, the last 30 days
-- and in all, instead of "check-ins" over 30 days. The return type changes, so the function is
-- dropped and created again.

drop function if exists public.admin_accounts();

create function public.admin_accounts()
returns table (
  user_id uuid,
  email text,
  status text,
  created_at timestamptz,
  workouts_7d bigint,
  workouts_30d bigint,
  workouts_total bigint,
  last_workout bigint
)
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  ms_7d bigint := (extract(epoch from now() - interval '7 days') * 1000)::bigint;
  ms_30d bigint := (extract(epoch from now() - interval '30 days') * 1000)::bigint;
begin
  if not public.is_admin() then
    raise exception 'only the admin can list accounts' using errcode = '42501';
  end if;
  return query
    select p.user_id, p.email, p.status, p.created_at,
      count(w.id) filter (where w.finished_at >= ms_7d),
      count(w.id) filter (where w.finished_at >= ms_30d),
      count(w.id),
      max(w.finished_at)
    from public.profiles p
    left join public.workouts w
      on w.user_id = p.user_id and w.finished_at is not null and w.deleted_at is null
    where p.email is not null
    group by p.user_id
    order by p.status = 'pending' desc, p.created_at desc;
end;
$$;

revoke execute on function public.admin_accounts() from public, anon;
grant execute on function public.admin_accounts() to authenticated;
