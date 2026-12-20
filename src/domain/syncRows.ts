// Conversion between the app's records and the rows of the Supabase tables
// (supabase/migrations), plus the rule that decides which version of a record wins.
import { parseTarget } from './backup'
import { safeWeekdays } from './weekdays'
import { rideKind, type Ride, type TrackPoint } from './ride'
import type { Exercise, ExerciseTarget, MuscleGroup, Routine, SetEntry, Workout, WorkoutExercise } from './types'

export interface SyncedRecords {
  exercises: Exercise
  workouts: Workout
  workoutExercises: WorkoutExercise
  sets: SetEntry
  routines: Routine
  rides: Ride
}
export type SyncTable = keyof SyncedRecords

/** Local table → server table. Pushed and pulled in this order. */
export const SYNC_TABLES = {
  exercises: 'exercises',
  workouts: 'workouts',
  workoutExercises: 'workout_exercises',
  sets: 'sets',
  routines: 'routines',
  rides: 'rides',
} as const satisfies Record<SyncTable, string>

export const SYNC_TABLE_NAMES = Object.keys(SYNC_TABLES) as SyncTable[]

/** A server row: snake_case columns, nulls for absent values. */
export type Row = Record<string, unknown> & { id: string; updated_at: number; server_updated_at?: string }

const opt = <T>(value: T | null | undefined): T | undefined => (value === null ? undefined : value)
const num = (value: unknown): number => Number(value)
const optNum = (value: unknown): number | undefined => (value === null || value === undefined ? undefined : Number(value))

/** Drops undefined fields, so records compare and store like the ones the app writes. */
function clean<T extends object>(record: T): T {
  for (const key of Object.keys(record) as (keyof T)[]) if (record[key] === undefined) delete record[key]
  return record
}

export function toRow(table: SyncTable, record: SyncedRecords[SyncTable], userId: string): Row {
  const common = { user_id: userId, id: record.id, updated_at: record.updatedAt, deleted_at: record.deletedAt ?? null }
  switch (table) {
    case 'exercises': {
      const r = record as Exercise
      return {
        ...common,
        builtin_key: r.builtinKey ?? null,
        name: r.name ?? null,
        muscle_group: r.muscleGroup,
        archived: r.archived ?? false,
        created_at: r.createdAt,
      }
    }
    case 'workouts': {
      const r = record as Workout
      return { ...common, started_at: r.startedAt, finished_at: r.finishedAt ?? null, notes: r.notes ?? null }
    }
    case 'workoutExercises': {
      const r = record as WorkoutExercise
      return { ...common, workout_id: r.workoutId, exercise_id: r.exerciseId, sort_order: r.order, target: r.target ?? null, superset_id: r.supersetId ?? null, routine_id: r.routineId ?? null }
    }
    case 'sets': {
      const r = record as SetEntry
      return {
        ...common,
        workout_id: r.workoutId,
        workout_exercise_id: r.workoutExerciseId,
        exercise_id: r.exerciseId,
        sort_order: r.order,
        weight_kg: r.weightKg,
        reps: r.reps,
        pending: r.pending ?? false,
        is_drop: r.drop ?? false,
        created_at: r.createdAt,
      }
    }
    case 'routines': {
      const r = record as Routine
      return { ...common, name: r.name, exercise_ids: r.exerciseIds, targets: r.targets ?? null, supersets: r.supersets ?? null, imported_exercise_ids: r.importedExerciseIds ?? null, weekdays: r.weekdays ?? null, plan_until: r.planUntil ?? null, created_at: r.createdAt }
    }
    case 'rides': {
      const r = record as Ride
      return {
        ...common,
        kind: rideKind(r),
        started_at: r.startedAt,
        finished_at: r.finishedAt ?? r.updatedAt,
        paused_ms: Math.round(r.pausedMs),
        distance_m: r.distanceM,
        moving_ms: Math.round(r.movingMs),
        gap_m: r.gapM,
        track: r.track.map((stretch) =>
          // five decimals are about a metre; seconds since the start are shorter than epoch ms
          stretch.map(([lat, lon, at]) => [Number(lat.toFixed(5)), Number(lon.toFixed(5)), Math.round((at - r.startedAt) / 1000)]),
        ),
      }
    }
  }
}

export function fromRow<T extends SyncTable>(table: T, row: Row): SyncedRecords[T]
export function fromRow(table: SyncTable, row: Row): SyncedRecords[SyncTable] {
  const common = { id: String(row.id), updatedAt: num(row.updated_at), deletedAt: optNum(row.deleted_at) }
  switch (table) {
    case 'exercises':
      return clean<Exercise>({
        ...common,
        builtinKey: opt(row.builtin_key as string | null),
        name: opt(row.name as string | null),
        muscleGroup: row.muscle_group as MuscleGroup,
        archived: row.archived ? true : undefined,
        createdAt: num(row.created_at),
      })
    case 'workouts':
      return clean<Workout>({
        ...common,
        startedAt: num(row.started_at),
        finishedAt: optNum(row.finished_at),
        notes: opt(row.notes as string | null),
      })
    case 'workoutExercises':
      return clean<WorkoutExercise>({
        ...common,
        workoutId: String(row.workout_id),
        exerciseId: String(row.exercise_id),
        order: num(row.sort_order),
        target: safeTarget(row.target),
        supersetId: opt(row.superset_id as string | null),
        routineId: opt(row.routine_id as string | null | undefined),
      })
    case 'sets':
      return clean<SetEntry>({
        ...common,
        workoutId: String(row.workout_id),
        workoutExerciseId: String(row.workout_exercise_id),
        exerciseId: String(row.exercise_id),
        order: num(row.sort_order),
        weightKg: num(row.weight_kg),
        reps: num(row.reps),
        pending: row.pending ? true : undefined,
        drop: row.is_drop ? true : undefined,
        createdAt: num(row.created_at),
      })
    case 'routines':
      return clean<Routine>({
        ...common,
        name: String(row.name),
        exerciseIds: Array.isArray(row.exercise_ids) ? row.exercise_ids.map(String) : [],
        targets: safeTargets(row.targets),
        supersets: safeSupersets(row.supersets),
        importedExerciseIds: Array.isArray(row.imported_exercise_ids) ? row.imported_exercise_ids.map(String) : undefined,
        weekdays: safeWeekdays(row.weekdays),
        planUntil: optNum(row.plan_until),
        createdAt: num(row.created_at),
      })
    case 'rides':
      return clean<Ride>({
        ...common,
        kind: row.kind === 'run' ? 'run' : undefined,
        startedAt: num(row.started_at),
        finishedAt: num(row.finished_at),
        pausedMs: num(row.paused_ms),
        distanceM: num(row.distance_m),
        movingMs: num(row.moving_ms),
        gapM: num(row.gap_m),
        track: safeTrack(row.track, num(row.started_at)),
      })
  }
}

/** A route from a jsonb column; malformed places are dropped. */
function safeTrack(value: unknown, startedAt: number): TrackPoint[][] {
  if (!Array.isArray(value)) return []
  return value
    .filter(Array.isArray)
    .map((stretch) =>
      stretch
        .filter((p): p is number[] => Array.isArray(p) && p.length === 3 && p.every(Number.isFinite))
        .map(([lat, lon, seconds]): TrackPoint => [lat, lon, startedAt + seconds * 1000]),
    )
    .filter((stretch) => stretch.length > 0)
}

/** Supersets from a jsonb column: lists of exercise ids; anything else is dropped. */
function safeSupersets(value: unknown): string[][] | undefined {
  if (!Array.isArray(value)) return undefined
  const groups = value.filter((g): g is string[] => Array.isArray(g) && g.length > 1 && g.every((id) => typeof id === 'string'))
  return groups.length ? groups : undefined
}

/** A prescription from a jsonb column; a malformed one is dropped rather than breaking sync. */
function safeTarget(value: unknown): ExerciseTarget | undefined {
  try {
    return parseTarget(value, 'target')
  } catch {
    return undefined
  }
}

function safeTargets(value: unknown): Record<string, ExerciseTarget> | undefined {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return undefined
  const out: Record<string, ExerciseTarget> = {}
  for (const [id, t] of Object.entries(value as Record<string, unknown>)) {
    const target = safeTarget(t)
    if (target) out[id] = target
  }
  return out
}

/**
 * Whether a version from the server replaces the local one: only when it is strictly newer,
 * the same rule the server applies to pushes (see the sync_guard trigger), so every device
 * ends up with the same version.
 */
export function remoteWins(local: { updatedAt: number } | undefined, remote: { updatedAt: number }): boolean {
  return !local || remote.updatedAt > local.updatedAt
}
