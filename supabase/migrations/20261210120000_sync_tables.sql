-- M6.1: tables for cloud sync (see PLAN.md, "M6 — Cloud sync").
--
-- One table per local (IndexedDB) table, holding every user's rows; row-level security lets each
-- user see and change only their own. Rows are never deleted by the app: `deleted_at` marks them
-- (soft delete), so deletions sync like any other change.
--
-- Conflicts: the client sends its record with `updated_at` (epoch ms from the device that made
-- the change). The `sync_guard` trigger drops an update whose `updated_at` is not newer than the
-- stored one, so an older or repeated push never overwrites newer data, and plain upserts are
-- safe. `server_updated_at` is set by the server on every accepted write; clients pull by it.
--
-- Ids are generated on the phone (UUIDs) and kept as text, so a malformed id from an old backup
-- cannot block a sync. The primary key is (user_id, id).
--
-- No foreign keys between these tables: rows can arrive in any order, and the app already copes
-- with a missing reference.

create or replace function public.sync_guard()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if tg_op = 'UPDATE' and new.updated_at <= old.updated_at then
    return null; -- keep the stored row: it is as new or newer
  end if;
  new.server_updated_at := now();
  return new;
end;
$$;

-- ---- tables -------------------------------------------------------------------

create table public.exercises (
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  id text not null,
  builtin_key text,
  name text,
  muscle_group text not null,
  archived boolean not null default false,
  created_at bigint not null,
  updated_at bigint not null,
  deleted_at bigint,
  server_updated_at timestamptz not null default now(),
  primary key (user_id, id),
  -- at most one row per built-in exercise per user (devices re-map their ids on first sync)
  unique (user_id, builtin_key)
);

create table public.workouts (
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  id text not null,
  started_at bigint not null,
  finished_at bigint,
  notes text,
  updated_at bigint not null,
  deleted_at bigint,
  server_updated_at timestamptz not null default now(),
  primary key (user_id, id)
);

create table public.workout_exercises (
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  id text not null,
  workout_id text not null,
  exercise_id text not null,
  sort_order integer not null,
  updated_at bigint not null,
  deleted_at bigint,
  server_updated_at timestamptz not null default now(),
  primary key (user_id, id)
);

create table public.sets (
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  id text not null,
  workout_id text not null,
  workout_exercise_id text not null,
  exercise_id text not null,
  sort_order integer not null,
  weight_kg double precision not null,
  reps integer not null,
  pending boolean not null default false,
  created_at bigint not null,
  updated_at bigint not null,
  deleted_at bigint,
  server_updated_at timestamptz not null default now(),
  primary key (user_id, id)
);

create table public.routines (
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  id text not null,
  name text not null,
  exercise_ids text[] not null default '{}',
  created_at bigint not null,
  updated_at bigint not null,
  deleted_at bigint,
  server_updated_at timestamptz not null default now(),
  primary key (user_id, id)
);

-- ---- per table: pull index, guard trigger, access ------------------------------

do $$
declare
  t text;
begin
  foreach t in array array['exercises', 'workouts', 'workout_exercises', 'sets', 'routines'] loop
    execute format('create index %I on public.%I (user_id, server_updated_at)', t || '_pull', t);
    execute format(
      'create trigger sync_guard before insert or update on public.%I
         for each row execute function public.sync_guard()', t);

    execute format('alter table public.%I enable row level security', t);
    execute format(
      'create policy "own rows: read" on public.%I for select to authenticated
         using ((select auth.uid()) = user_id)', t);
    execute format(
      'create policy "own rows: add" on public.%I for insert to authenticated
         with check ((select auth.uid()) = user_id)', t);
    execute format(
      'create policy "own rows: change" on public.%I for update to authenticated
         using ((select auth.uid()) = user_id) with check ((select auth.uid()) = user_id)', t);
    -- no delete policy: the app only soft-deletes; deleting the account removes the rows (cascade)

    execute format('revoke all on public.%I from anon, authenticated', t);
    execute format('grant select, insert, update on public.%I to authenticated', t);
  end loop;
end;
$$;
