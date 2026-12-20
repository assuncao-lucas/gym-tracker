-- Runs, measured as the bike rides are and kept in the same table: only the kind tells them apart.
--
-- The rides already saved are bike rides. An app from before this goes on working (it does not send
-- the column, and the default fills it).
-- Apply in the SQL Editor of pump-dev, then pump, BEFORE deploying the app version that has runs.

alter table public.rides
  add column kind text not null default 'bike' check (kind in ('bike', 'run'));
