-- Weekly plan: the days of the week a routine is planned for, every week.
-- routines.weekdays: 0 Sunday … 6 Saturday (as JavaScript's Date.getDay), sorted, no repeats; null when not planned.
-- Apply in the SQL Editor of pump-dev, then pump, before deploying the app version that sends it.

alter table public.routines add column if not exists weekdays smallint[];

alter table public.routines drop constraint if exists routines_weekdays_valid;
alter table public.routines
  add constraint routines_weekdays_valid check (weekdays is null or weekdays <@ array[0, 1, 2, 3, 4, 5, 6]::smallint[]);

-- routines.plan_until: the weekly plan repeats until this day (ms since 1970, the start of that day); null: every week.
alter table public.routines add column if not exists plan_until bigint;

-- workout_exercises.routine_id: the routine an exercise came from, so that the end of the workout can
-- offer to update that routine's planned loads and reps; null for exercises added by hand.
alter table public.workout_exercises add column if not exists routine_id text;
