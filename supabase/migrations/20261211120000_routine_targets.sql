-- Per-exercise prescriptions (sets, reps or method, rest, notes), e.g. imported from a trainer's PDF.
-- routines.targets: { "<exercise id>": { "sets": 3, "reps": "12", "restSeconds": 60, "notes": "..." } }
-- workout_exercises.target: the same object, copied when a workout starts from the routine.
-- Apply in the SQL Editor of pump-dev, then pump, before deploying the app version that sends them.

alter table public.routines add column if not exists targets jsonb;
alter table public.workout_exercises add column if not exists target jsonb;
-- the exercises a routine's import created, offered for removal when the routine is deleted
alter table public.routines add column if not exists imported_exercise_ids text[];

alter table public.routines drop constraint if exists routines_targets_is_object;
alter table public.routines
  add constraint routines_targets_is_object check (targets is null or jsonb_typeof(targets) = 'object');
alter table public.workout_exercises drop constraint if exists workout_exercises_target_is_object;
alter table public.workout_exercises
  add constraint workout_exercises_target_is_object check (target is null or jsonb_typeof(target) = 'object');
