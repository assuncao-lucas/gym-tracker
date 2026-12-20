// Backup file format, validation, and merging a backup into the data already on the device.
import type { Ride, TrackPoint } from './ride'
import { safeWeekdays } from './weekdays'
import { MUSCLE_GROUPS, type Exercise, type ExerciseTarget, type MuscleGroup, type Routine, type SetEntry, type Workout, type WorkoutExercise } from './types'

export const BACKUP_FORMAT = 1

/** Every record, soft-deleted ones included (a deletion must survive a restore too). */
export interface BackupData {
  exercises: Exercise[]
  workouts: Workout[]
  workoutExercises: WorkoutExercise[]
  sets: SetEntry[]
  routines: Routine[]
  /** Finished bike rides, with their routes. */
  rides: Ride[]
}

export interface BackupFile extends BackupData {
  app: 'gym-tracker'
  format: number
  exportedAt: number
  appVersion: string
}

export function makeBackup(data: BackupData, exportedAt: number, appVersion: string): BackupFile {
  return { app: 'gym-tracker', format: BACKUP_FORMAT, exportedAt, appVersion, ...data }
}

export type BackupErrorCode = 'notJson' | 'notBackup' | 'newerFormat' | 'invalid'

export class BackupError extends Error {
  readonly code: BackupErrorCode
  constructor(code: BackupErrorCode, detail?: string) {
    super(detail ? `${code}: ${detail}` : code)
    this.code = code
  }
}

// ---- validation ------------------------------------------------------------

type Raw = Record<string, unknown>

const isObject = (v: unknown): v is Raw => typeof v === 'object' && v !== null && !Array.isArray(v)
const isTime = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v) && v >= 0

function req<T>(r: Raw, key: string, check: (v: unknown) => v is T, where: string): T {
  const v = r[key]
  if (!check(v)) throw new BackupError('invalid', `${where}.${key}`)
  return v
}

function opt<T>(r: Raw, key: string, check: (v: unknown) => v is T, where: string): T | undefined {
  return r[key] === undefined || r[key] === null ? undefined : req(r, key, check, where)
}

const str = (v: unknown): v is string => typeof v === 'string' && v.length > 0 && v.length <= 500
const text = (v: unknown): v is string => typeof v === 'string' && v.length <= 5000
const bool = (v: unknown): v is boolean => typeof v === 'boolean'
const count = (v: unknown): v is number => typeof v === 'number' && Number.isInteger(v) && v >= 0 && v < 100000
const weight = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v) && v >= 0 && v < 10000

/** Keeps only known fields, so nothing unexpected from a file ends up in the database. */
function syncFields(r: Raw, where: string) {
  const deletedAt = opt(r, 'deletedAt', isTime, where)
  return { id: req(r, 'id', str, where), updatedAt: req(r, 'updatedAt', isTime, where), ...(deletedAt !== undefined && { deletedAt }) }
}

function parseExercise(r: Raw, where: string): Exercise {
  const builtinKey = opt(r, 'builtinKey', str, where)
  const name = opt(r, 'name', str, where)
  if (!builtinKey && !name) throw new BackupError('invalid', `${where}: no name`)
  const group = r.muscleGroup
  const archived = opt(r, 'archived', bool, where)
  return {
    ...syncFields(r, where),
    ...(builtinKey && { builtinKey }),
    ...(name && { name }),
    muscleGroup: (MUSCLE_GROUPS as readonly unknown[]).includes(group) ? (group as MuscleGroup) : 'other',
    ...(archived && { archived }),
    createdAt: req(r, 'createdAt', isTime, where),
  }
}

function parseWorkout(r: Raw, where: string): Workout {
  const finishedAt = opt(r, 'finishedAt', isTime, where)
  const notes = opt(r, 'notes', text, where)
  return {
    ...syncFields(r, where),
    startedAt: req(r, 'startedAt', isTime, where),
    ...(finishedAt !== undefined && { finishedAt }),
    ...(notes && { notes }),
  }
}

function parseWorkoutExercise(r: Raw, where: string): WorkoutExercise {
  const supersetId = opt(r, 'supersetId', str, where)
  const routineId = opt(r, 'routineId', str, where)
  return {
    ...syncFields(r, where),
    workoutId: req(r, 'workoutId', str, where),
    exerciseId: req(r, 'exerciseId', str, where),
    order: req(r, 'order', count, where),
    ...(r.target !== undefined && r.target !== null && { target: parseTarget(r.target, `${where}.target`) }),
    ...(supersetId && { supersetId }),
    ...(routineId && { routineId }),
  }
}

function parseSet(r: Raw, where: string): SetEntry {
  const pending = opt(r, 'pending', bool, where)
  const drop = opt(r, 'drop', bool, where)
  return {
    ...(pending && { pending }),
    ...(drop && { drop }),
    ...syncFields(r, where),
    workoutId: req(r, 'workoutId', str, where),
    workoutExerciseId: req(r, 'workoutExerciseId', str, where),
    exerciseId: req(r, 'exerciseId', str, where),
    order: req(r, 'order', count, where),
    weightKg: req(r, 'weightKg', weight, where),
    reps: req(r, 'reps', count, where),
    createdAt: req(r, 'createdAt', isTime, where),
  }
}

/** A prescription, or undefined when absent. Anything malformed makes the file invalid. */
export function parseTarget(value: unknown, where: string): ExerciseTarget | undefined {
  if (value === undefined || value === null) return undefined
  if (typeof value !== 'object' || Array.isArray(value)) throw new BackupError('invalid', where)
  const t = value as Record<string, unknown>
  const target: ExerciseTarget = {}
  if (t.sets !== undefined) {
    if (!Number.isInteger(t.sets) || (t.sets as number) < 1 || (t.sets as number) > 50) throw new BackupError('invalid', `${where}.sets`)
    target.sets = t.sets as number
  }
  if (t.restSeconds !== undefined) {
    if (!Number.isInteger(t.restSeconds) || (t.restSeconds as number) < 0 || (t.restSeconds as number) > 3600)
      throw new BackupError('invalid', `${where}.restSeconds`)
    target.restSeconds = t.restSeconds as number
  }
  if (t.drops !== undefined) {
    if (!Number.isInteger(t.drops) || (t.drops as number) < 0 || (t.drops as number) > 10) throw new BackupError('invalid', `${where}.drops`)
    target.drops = t.drops as number
  }
  if (t.dropsOn !== undefined) {
    if (t.dropsOn !== 'last' && t.dropsOn !== 'each') throw new BackupError('invalid', `${where}.dropsOn`)
    target.dropsOn = t.dropsOn
  }
  for (const [key, max] of [['repsPlan', 1000], ['weightsPlan', 2000]] as const) {
    const plan = t[key]
    if (plan === undefined) continue
    if (!Array.isArray(plan) || plan.length > 50 || !plan.every((n) => typeof n === 'number' && Number.isFinite(n) && n >= 0 && n <= max))
      throw new BackupError('invalid', `${where}.${key}`)
    target[key] = [...(plan as number[])]
  }
  for (const key of ['reps', 'notes'] as const) {
    if (t[key] === undefined) continue
    if (typeof t[key] !== 'string' || (t[key] as string).length > 2000) throw new BackupError('invalid', `${where}.${key}`)
    target[key] = t[key] as string
  }
  return target
}

function parseRoutine(r: Raw, where: string): Routine {
  const ids = r.exerciseIds
  if (!Array.isArray(ids) || !ids.every(str) || ids.length > 200) throw new BackupError('invalid', `${where}.exerciseIds`)
  const imported = r.importedExerciseIds
  if (imported !== undefined && (!Array.isArray(imported) || !imported.every(str) || imported.length > 200))
    throw new BackupError('invalid', `${where}.importedExerciseIds`)
  const supersets = r.supersets
  if (
    supersets !== undefined &&
    (!Array.isArray(supersets) || supersets.length > 100 || !supersets.every((g) => Array.isArray(g) && g.length <= 200 && g.every(str)))
  )
    throw new BackupError('invalid', `${where}.supersets`)
  let targets: Routine['targets']
  if (r.targets !== undefined && r.targets !== null) {
    if (typeof r.targets !== 'object' || Array.isArray(r.targets)) throw new BackupError('invalid', `${where}.targets`)
    targets = {}
    for (const [id, value] of Object.entries(r.targets as Record<string, unknown>)) {
      const target = parseTarget(value, `${where}.targets.${id}`)
      if (target) targets[id] = target
    }
  }
  return {
    ...syncFields(r, where),
    name: req(r, 'name', str, where),
    exerciseIds: [...ids],
    ...(targets && { targets }),
    ...(supersets && { supersets: (supersets as string[][]).map((g) => [...g]) }),
    ...(imported && { importedExerciseIds: [...imported] }),
    ...(safeWeekdays(r.weekdays) && { weekdays: safeWeekdays(r.weekdays) }),
    ...(isTime(r.planUntil) && { planUntil: r.planUntil as number }),
    createdAt: req(r, 'createdAt', isTime, where),
  }
}

const amount = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v) && v >= 0
const isPlace = (p: unknown): p is TrackPoint =>
  Array.isArray(p) && p.length === 3 && p.every(Number.isFinite) && Math.abs(p[0]) <= 90 && Math.abs(p[1]) <= 180 && p[2] >= 0

function parseRide(r: Raw, where: string): Ride {
  const { track } = r
  if (!Array.isArray(track) || !track.every((stretch) => Array.isArray(stretch) && stretch.every(isPlace))) throw new BackupError('invalid', `${where}.track`)
  return {
    ...syncFields(r, where),
    ...(r.kind === 'run' && { kind: 'run' }),
    startedAt: req(r, 'startedAt', isTime, where),
    finishedAt: req(r, 'finishedAt', isTime, where),
    pausedMs: req(r, 'pausedMs', amount, where),
    distanceM: req(r, 'distanceM', amount, where),
    movingMs: req(r, 'movingMs', amount, where),
    gapM: req(r, 'gapM', amount, where),
    track: (track as TrackPoint[][]).map((stretch) => stretch.map(([lat, lon, at]): TrackPoint => [lat, lon, at])),
  }
}

function parseList<T>(file: Raw, key: keyof BackupData, parse: (r: Raw, where: string) => T): T[] {
  const list = file[key]
  if (!Array.isArray(list)) throw new BackupError('notBackup', key)
  return list.map((r, i) => {
    if (!isObject(r)) throw new BackupError('invalid', `${key}[${i}]`)
    return parse(r, `${key}[${i}]`)
  })
}

/** Reads a backup file's text. Throws a BackupError saying what is wrong with it. */
export function parseBackup(fileText: string): BackupFile {
  let raw: unknown
  try {
    raw = JSON.parse(fileText)
  } catch {
    throw new BackupError('notJson')
  }
  if (!isObject(raw) || raw.app !== 'gym-tracker') throw new BackupError('notBackup')
  if (typeof raw.format !== 'number') throw new BackupError('notBackup', 'format')
  if (raw.format > BACKUP_FORMAT) throw new BackupError('newerFormat')
  return {
    app: 'gym-tracker',
    format: raw.format,
    exportedAt: isTime(raw.exportedAt) ? raw.exportedAt : 0,
    appVersion: typeof raw.appVersion === 'string' ? raw.appVersion : '?',
    exercises: parseList(raw, 'exercises', parseExercise),
    workouts: parseList(raw, 'workouts', parseWorkout),
    workoutExercises: parseList(raw, 'workoutExercises', parseWorkoutExercise),
    sets: parseList(raw, 'sets', parseSet),
    // Routines arrived in v0.4.0; older backups have none.
    routines: raw.routines === undefined ? [] : parseList(raw, 'routines', parseRoutine),
    // Rides arrived in v0.48.1.
    rides: raw.rides === undefined ? [] : parseList(raw, 'rides', parseRide),
  }
}

// ---- merging ---------------------------------------------------------------

export interface MergeCounts {
  added: number
  updated: number
}

export interface MergePlan {
  /** Records to write (new ones, and ones the backup has a newer version of). */
  writes: BackupData
  counts: Record<keyof BackupData, MergeCounts>
}

/**
 * Merges a backup into the local data. Nothing is deleted: a record only in the backup is
 * added, a record in both keeps whichever was changed last (`updatedAt`), and a deletion
 * travels as a newer record with `deletedAt` set.
 *
 * Built-in exercises get a fresh id on every device, so a backup's built-in exercise is matched
 * to the local one with the same `builtinKey`, and the backup's workouts are pointed at it.
 */
export function planMerge(local: BackupData, incoming: BackupData): MergePlan {
  const localBuiltin = new Map(local.exercises.filter((e) => e.builtinKey).map((e) => [e.builtinKey!, e.id]))
  const exerciseId = new Map<string, string>()
  for (const e of incoming.exercises) {
    const localId = e.builtinKey ? localBuiltin.get(e.builtinKey) : undefined
    if (localId && localId !== e.id) exerciseId.set(e.id, localId)
  }
  const remap = (id: string) => exerciseId.get(id) ?? id

  const merge = <T extends { id: string; updatedAt: number }>(mine: readonly T[], theirs: readonly T[]) => {
    const byId = new Map(mine.map((r) => [r.id, r]))
    const writes: T[] = []
    const counts: MergeCounts = { added: 0, updated: 0 }
    for (const r of theirs) {
      const existing = byId.get(r.id)
      if (!existing) counts.added++
      else if (r.updatedAt > existing.updatedAt) counts.updated++
      else continue
      writes.push(r)
      byId.set(r.id, r) // a record listed twice in a file counts once
    }
    return { writes, counts }
  }

  const exercises = merge(
    local.exercises,
    incoming.exercises.map((e) => ({ ...e, id: remap(e.id) })),
  )
  const workouts = merge(local.workouts, incoming.workouts)
  const workoutExercises = merge(
    local.workoutExercises,
    incoming.workoutExercises.map((we) => ({ ...we, exerciseId: remap(we.exerciseId) })),
  )
  const sets = merge(
    local.sets,
    incoming.sets.map((s) => ({ ...s, exerciseId: remap(s.exerciseId) })),
  )
  const routines = merge(
    local.routines,
    incoming.routines.map((r) => ({
      ...r,
      exerciseIds: r.exerciseIds.map(remap),
      ...(r.targets && { targets: Object.fromEntries(Object.entries(r.targets).map(([id, t]) => [remap(id), t])) }),
      ...(r.supersets && { supersets: r.supersets.map((g) => g.map(remap)) }),
    })),
  )
  const rides = merge(local.rides, incoming.rides)
  return {
    writes: {
      exercises: exercises.writes,
      workouts: workouts.writes,
      workoutExercises: workoutExercises.writes,
      sets: sets.writes,
      routines: routines.writes,
      rides: rides.writes,
    },
    counts: {
      exercises: exercises.counts,
      workouts: workouts.counts,
      workoutExercises: workoutExercises.counts,
      sets: sets.counts,
      routines: routines.counts,
      rides: rides.counts,
    },
  }
}

// ---- reminder ----------------------------------------------------------------

export const BACKUP_REMINDER_DAYS = 7

/**
 * How many finished workouts are not in any backup yet, if it is time to remind about it:
 * there is something new, and no backup was made in the last week. Undefined when no reminder.
 */
export function workoutsNeedingBackup(
  finishedAt: readonly number[],
  lastBackupAt: number | undefined,
  now: number,
): number | undefined {
  const pending = finishedAt.filter((t) => lastBackupAt === undefined || t > lastBackupAt).length
  if (pending === 0) return undefined
  if (lastBackupAt !== undefined && now - lastBackupAt < BACKUP_REMINDER_DAYS * 86400000) return undefined
  return pending
}
