-- Accounts by invitation: every new account waits for the owner's approval, and records which
-- version of the terms of use it accepted.
--
-- * `profiles`: one row per account, created by a trigger when the account is created. `status`
--   starts as 'pending'; only 'approved' accounts can read or write the sync tables (the policies
--   below). The app signs out an account that is not approved and says it is under review.
-- * The admin (the owner) sees every profile and approves or rejects with `review_signup`. Set the
--   admin by hand, once per project, in the SQL editor:
--     update public.profiles set is_admin = true where email = '<your e-mail>';
-- * Terms: sign-up passes `terms_version` in the user metadata; `accept_terms` records a newer
--   version later (accounts created before the terms existed get a pop-up asking for it).
-- * The new-sign-up e-mail to the owner is sent by the Edge Function `notify-signup`, called by a
--   Database Webhook on inserts into `profiles` (see supabase/README.md).
--
-- Accounts that exist when this runs are approved (they predate the approval step).

-- ---- settings that differ between projects (no access from the app) -------------

create table public.app_settings (
  key text primary key,
  value text not null
);
alter table public.app_settings enable row level security;
revoke all on public.app_settings from anon, authenticated;
-- pump-dev only, so the schema check's anonymous throwaway users can sync:
--   insert into public.app_settings values ('auto_approve_anonymous', 'on');

-- ---- profiles -------------------------------------------------------------------

create table public.profiles (
  user_id uuid primary key references auth.users (id) on delete cascade,
  email text,
  status text not null default 'pending' check (status in ('pending', 'approved', 'rejected')),
  is_admin boolean not null default false,
  terms_version text,
  terms_accepted_at timestamptz,
  created_at timestamptz not null default now(),
  reviewed_at timestamptz
);

alter table public.profiles enable row level security;
revoke all on public.profiles from anon, authenticated;
grant select on public.profiles to authenticated;

create or replace function public.is_approved()
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (select 1 from public.profiles where user_id = auth.uid() and status = 'approved');
$$;

create or replace function public.is_admin()
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (select 1 from public.profiles where user_id = auth.uid() and is_admin and status = 'approved');
$$;

-- Each account reads its own profile; the admin reads all of them. Nobody writes them directly:
-- the functions below do.
create policy "profiles: own or admin" on public.profiles for select to authenticated
  using (user_id = (select auth.uid()) or (select public.is_admin()));

create or replace function public.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  terms text := new.raw_user_meta_data ->> 'terms_version';
  auto boolean := new.is_anonymous and exists (
    select 1 from public.app_settings where key = 'auto_approve_anonymous' and value = 'on');
begin
  insert into public.profiles (user_id, email, status, terms_version, terms_accepted_at)
  values (new.id, new.email, case when auto then 'approved' else 'pending' end,
          terms, case when terms is not null then now() end);
  return new;
end;
$$;

create trigger on_auth_user_created
  after insert on auth.users
  for each row execute function public.handle_new_user();

-- The accounts that already exist are approved, without accepted terms (the app asks for them).
insert into public.profiles (user_id, email, status, reviewed_at)
select id, email, 'approved', now() from auth.users
on conflict (user_id) do nothing;

-- ---- functions the app calls ------------------------------------------------------

-- Records that the signed-in account accepted a version of the terms.
create or replace function public.accept_terms(version text)
returns void
language sql
security definer
set search_path = ''
as $$
  update public.profiles set terms_version = version, terms_accepted_at = now()
  where user_id = auth.uid();
$$;

-- The admin approves or rejects an account.
create or replace function public.review_signup(target uuid, approve boolean)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  if not public.is_admin() then
    raise exception 'only the admin can review sign-ups' using errcode = '42501';
  end if;
  update public.profiles
  set status = case when approve then 'approved' else 'rejected' end, reviewed_at = now()
  where user_id = target and not is_admin;
end;
$$;

-- For the admin: every account with its check-ins (finished workouts), for the list in Settings.
create or replace function public.admin_accounts()
returns table (
  user_id uuid,
  email text,
  status text,
  created_at timestamptz,
  checkins_30d bigint,
  checkins_total bigint,
  last_checkin bigint
)
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  if not public.is_admin() then
    raise exception 'only the admin can list accounts' using errcode = '42501';
  end if;
  return query
    select p.user_id, p.email, p.status, p.created_at,
      count(w.id) filter (where w.finished_at >= (extract(epoch from now() - interval '30 days') * 1000)::bigint),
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

revoke execute on function public.accept_terms(text), public.review_signup(uuid, boolean),
  public.admin_accounts(), public.is_approved(), public.is_admin() from public, anon;
grant execute on function public.accept_terms(text), public.review_signup(uuid, boolean),
  public.admin_accounts(), public.is_approved(), public.is_admin() to authenticated;
revoke execute on function public.handle_new_user() from public, anon, authenticated;

-- ---- the sync tables: only approved accounts ----------------------------------------

do $$
declare
  t text;
begin
  foreach t in array array['exercises', 'workouts', 'workout_exercises', 'sets', 'routines'] loop
    execute format('drop policy "own rows: read" on public.%I', t);
    execute format('drop policy "own rows: add" on public.%I', t);
    execute format('drop policy "own rows: change" on public.%I', t);
    execute format(
      'create policy "own rows, approved: read" on public.%I for select to authenticated
         using ((select auth.uid()) = user_id and (select public.is_approved()))', t);
    execute format(
      'create policy "own rows, approved: add" on public.%I for insert to authenticated
         with check ((select auth.uid()) = user_id and (select public.is_approved()))', t);
    execute format(
      'create policy "own rows, approved: change" on public.%I for update to authenticated
         using ((select auth.uid()) = user_id and (select public.is_approved()))
         with check ((select auth.uid()) = user_id and (select public.is_approved()))', t);
  end loop;
end;
$$;
