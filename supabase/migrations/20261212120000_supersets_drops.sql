-- Supersets and drop sets.
-- workout_exercises.superset_id: exercises next to each other with the same id form a superset.
-- routines.supersets: [["<exercise id>", "<exercise id>", ...], ...], runs of consecutive exercises.
-- sets.is_drop: a drop set, done right after the set before it with no rest.
-- Apply in the SQL Editor of pump-dev, then pump, before deploying the app version that sends them.

alter table public.workout_exercises add column if not exists superset_id text;
alter table public.routines add column if not exists supersets jsonb;
alter table public.sets add column if not exists is_drop boolean not null default false;

alter table public.routines drop constraint if exists routines_supersets_is_array;
alter table public.routines
  add constraint routines_supersets_is_array check (supersets is null or jsonb_typeof(supersets) = 'array');
