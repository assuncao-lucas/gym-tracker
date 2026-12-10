import Dexie, { type EntityTable } from 'dexie'
import { BUILTIN_EXERCISES } from '../domain/builtinExercises'
import type { Exercise, Routine, SetEntry, Workout, WorkoutExercise } from '../domain/types'

export type GymDB = Dexie & {
  exercises: EntityTable<Exercise, 'id'>
  workouts: EntityTable<Workout, 'id'>
  workoutExercises: EntityTable<WorkoutExercise, 'id'>
  sets: EntityTable<SetEntry, 'id'>
  routines: EntityTable<Routine, 'id'>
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

export function openDatabase(name = 'gym-tracker'): GymDB {
  const db = new Dexie(name) as GymDB
  db.version(1).stores({
    exercises: 'id, builtinKey',
    workouts: 'id, startedAt',
    workoutExercises: 'id, workoutId, exerciseId',
    sets: 'id, workoutId, workoutExerciseId, exerciseId',
  })
  db.version(2).stores({ routines: 'id' })
  // Runs once, when the database is first created.
  db.on('populate', (tx) => {
    void tx.table('exercises').bulkAdd(builtinExerciseRecords(Date.now()))
  })
  return db
}
