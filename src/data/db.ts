import Dexie, { type EntityTable, type Transaction } from 'dexie'
import { BUILTIN_EXERCISES } from '../domain/builtinExercises'
import type { ExerciseDigest } from '../domain/progress'
import type { Ride } from '../domain/ride'
import type { Exercise, Routine, SetEntry, Workout, WorkoutExercise } from '../domain/types'
import { markExercises, markWorkout } from './statsCache'

export type GymDB = Dexie & {
  exercises: EntityTable<Exercise, 'id'>
  workouts: EntityTable<Workout, 'id'>
  workoutExercises: EntityTable<WorkoutExercise, 'id'>
  sets: EntityTable<SetEntry, 'id'>
  routines: EntityTable<Routine, 'id'>
  /** Cloud sync bookkeeping: pull cursors, the account the data belongs to, last sync time. */
  syncState: EntityTable<{ key: string; value: unknown }, 'key'>
  /** Local only, never synced nor backed up: each exercise's start-screen digest (see statsCache). */
  exerciseStats: EntityTable<ExerciseDigest & { exerciseId: string }, 'exerciseId'>
  /** Bike rides and runs, with their routes. */
  rides: EntityTable<Ride, 'id'>
}

/** Local tables that sync to the server (see domain/syncRows). */
export const SYNCED_TABLES = ['exercises', 'workouts', 'workoutExercises', 'sets', 'routines', 'rides'] as const

/**
 * Every write made by the app marks the record with `syncPending: 1` (an indexed field), so the
 * sync engine knows what to push. Writes made by the sync engine itself run inside
 * `syncTransaction` and are not marked. The field never leaves the phone: it is stripped from
 * backups and from rows sent to the server.
 */
export const PENDING = 'syncPending'

/** A ride is sent once finished: while it goes it is saved every few seconds, its whole route each time. */
export const readyToSend = (record: object) => !('track' in record) || (record as Ride).finishedAt !== undefined

const syncTransactions = new WeakSet<object>()

function madeBySync(trans: Transaction | undefined): boolean {
  for (let t: (Transaction & { parent?: Transaction }) | undefined = trans; t; t = t.parent) {
    if (syncTransactions.has(t)) return true
  }
  return false
}

/** Runs `fn` in a read-write transaction over the synced tables whose writes are not marked pending. */
export function syncTransaction<T>(db: GymDB, fn: () => Promise<T>): Promise<T> {
  const tables = [...SYNCED_TABLES.map((t) => db[t]), db.syncState]
  return db.transaction('rw', tables, (tx) => {
    syncTransactions.add(tx)
    return fn()
  })
}

/** A record without the local-only sync marker. */
export function withoutPending<T extends object>(record: T): T {
  if (!(PENDING in record)) return record
  const copy = { ...record } as Record<string, unknown>
  delete copy[PENDING]
  return copy as T
}

export function newId(): string {
  // randomUUID only exists in secure contexts (https/localhost); the fallback keeps
  // the app usable when it is opened over plain http on the local network.
  if (typeof crypto.randomUUID === 'function') return crypto.randomUUID()
  const b = crypto.getRandomValues(new Uint8Array(16))
  b[6] = (b[6] & 0x0f) | 0x40
  b[8] = (b[8] & 0x3f) | 0x80
  const h = [...b].map((x) => x.toString(16).padStart(2, '0')).join('')
  return `${h.slice(0, 8)}-${h.slice(8, 12)}-${h.slice(12, 16)}-${h.slice(16, 20)}-${h.slice(20)}`
}

export function builtinExerciseRecords(now: number): Exercise[] {
  return BUILTIN_EXERCISES.map(({ key, muscleGroup }) => ({
    id: newId(),
    builtinKey: key,
    muscleGroup,
    createdAt: now,
    updatedAt: now,
  }))
}

/**
 * Adds the built-in exercises this database does not have yet (new in an app update). Their ids
 * are derived from the key, so two phones adding the same one agree on it.
 */
export async function addMissingBuiltins(db: GymDB): Promise<void> {
  // one read of the table: walking the index key by key took ~16 ms a step in WebKit (Safari), so
  // close to a second at every start, with every screen's first read waiting behind it
  const have = new Set((await db.exercises.toArray()).flatMap((e) => e.builtinKey ?? []))
  const now = Date.now()
  const missing = BUILTIN_EXERCISES.filter(({ key }) => !have.has(key)).map(
    ({ key, muscleGroup }): Exercise => ({ id: `builtin-${key}`, builtinKey: key, muscleGroup, createdAt: now, updatedAt: now }),
  )
  if (missing.length) await db.exercises.bulkPut(missing)
}

export function openDatabase(name = 'gym-tracker'): GymDB {
  const db = new Dexie(name) as GymDB
  db.version(1).stores({
    exercises: 'id, builtinKey',
    workouts: 'id, startedAt',
    workoutExercises: 'id, workoutId, exerciseId',
    sets: 'id, workoutId, workoutExerciseId, exerciseId',
  })
  db.version(2).stores({ routines: 'id' })
  db.version(3).stores({
    exercises: 'id, builtinKey, syncPending',
    workouts: 'id, startedAt, syncPending',
    workoutExercises: 'id, workoutId, exerciseId, syncPending',
    sets: 'id, workoutId, workoutExerciseId, exerciseId, syncPending',
    routines: 'id, syncPending',
    syncState: 'key',
  })
  db.version(4).stores({ exerciseStats: 'exerciseId' })
  db.version(5).stores({ rides: 'id, startedAt' })
  db.version(6)
    .stores({ rides: 'id, startedAt, syncPending' })
    // the rides from before they were synced
    .upgrade((tx) => tx.table('rides').filter(readyToSend).modify({ [PENDING]: 1 }))
  for (const name of SYNCED_TABLES) {
    const table = db.table(name)
    table.hook('creating', (_key, obj: Record<string, unknown>, trans) => {
      if (!madeBySync(trans) && readyToSend(obj)) obj[PENDING] = 1
    })
    table.hook('updating', (mods, _key, obj, trans) => {
      // a record replaced whole (a backup's newer version) loses the marker it had: it is set again
      if (madeBySync(trans) || !readyToSend({ ...obj, ...mods })) return undefined
      return { [PENDING]: 1 }
    })
  }
  // Every write that can change an exercise's history marks what it touches, for the start
  // screen's digests (statsCache.ts). A write that only clears the sync marker changes nothing.
  const onlyMarker = (mods: object) => Object.keys(mods).every((k) => k === PENDING)
  db.sets.hook('creating', (_key, obj) => {
    markExercises(db.name, [obj.exerciseId])
  })
  db.sets.hook('updating', (mods: Partial<SetEntry>, _key, obj) => {
    if (!onlyMarker(mods)) markExercises(db.name, [obj.exerciseId, mods.exerciseId])
    return undefined
  })
  db.sets.hook('deleting', (_key, obj) => {
    markExercises(db.name, [obj?.exerciseId])
  })
  db.workouts.hook('creating', (key) => {
    markWorkout(db.name, key)
  })
  db.workouts.hook('updating', (mods, key) => {
    if (!onlyMarker(mods)) markWorkout(db.name, key)
    return undefined
  })
  db.workouts.hook('deleting', (key) => {
    markWorkout(db.name, key)
  })
  db.exercises.hook('updating', (mods, key) => {
    if (!onlyMarker(mods)) markExercises(db.name, [key])
    return undefined
  })
  // Runs once, when the database is first created.
  db.on('populate', (tx) => {
    void tx.table('exercises').bulkAdd(builtinExerciseRecords(Date.now()))
  })
  // Runs on every open: adds built-in exercises introduced after the database was created.
  db.on('ready', () => addMissingBuiltins(db))
  return db
}
