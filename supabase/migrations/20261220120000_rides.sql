-- Bike rides measured by GPS, synced like the workouts (see 20261210120000_sync_tables.sql).
--
-- Each approved account reads and writes only its own rides. The app offers rides to the owner's
-- account only for now; opening them to everyone is a change in the app (and in the terms, which
-- must then mention the location), not here.
--
-- rides.track: the route, in stretches (a pause starts a new one): [[[lat, lon, seconds since the
-- start], ...], ...]. It tells where one lives: a ride deleted for good keeps its row, without it.
-- Apply in the SQL Editor of pump-dev, then pump, BEFORE deploying the app version that syncs rides.

create table public.rides (
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  id text not null,
  started_at bigint not null,
  finished_at bigint not null,
  paused_ms bigint not null default 0,
  distance_m double precision not null,
  moving_ms bigint not null,
  gap_m double precision not null default 0,
  track jsonb not null default '[]' check (jsonb_typeof(track) = 'array'),
  updated_at bigint not null,
  deleted_at bigint,
  server_updated_at timestamptz not null default now(),
  primary key (user_id, id)
);

create index rides_pull on public.rides (user_id, server_updated_at);
create trigger sync_guard before insert or update on public.rides
  for each row execute function public.sync_guard();

alter table public.rides enable row level security;
revoke all on public.rides from anon, authenticated;
grant select, insert, update on public.rides to authenticated;

create policy "own rows, approved: read" on public.rides for select to authenticated
  using ((select auth.uid()) = user_id and (select public.is_approved()));
create policy "own rows, approved: add" on public.rides for insert to authenticated
  with check ((select auth.uid()) = user_id and (select public.is_approved()));
create policy "own rows, approved: change" on public.rides for update to authenticated
  using ((select auth.uid()) = user_id and (select public.is_approved()))
  with check ((select auth.uid()) = user_id and (select public.is_approved()));
