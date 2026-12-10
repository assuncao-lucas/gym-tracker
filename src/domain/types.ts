// Domain types. Plain data, no React or storage imports, so this folder can be
// reused unchanged if the app is ever rebuilt as a native (Expo) app.

export const MUSCLE_GROUPS = ['chest', 'back', 'legs', 'shoulders', 'arms', 'core', 'other'] as const
export type MuscleGroup = (typeof MUSCLE_GROUPS)[number]

/** Fields every stored record has, so a sync backend can be added later. */
export interface Syncable {
  id: string
  updatedAt: number // epoch ms
  deletedAt?: number // soft delete
}

export interface Exercise extends Syncable {
  /** Set for exercises from the built-in list: their name comes from the translations. */
  builtinKey?: string
  /** User-given name. Always set for user-created exercises; overrides the translation for built-in ones. */
  name?: string
  muscleGroup: MuscleGroup
  archived?: boolean
  createdAt: number
}

export interface Workout extends Syncable {
  startedAt: number
  finishedAt?: number
  notes?: string
}

/** An exercise placed in a workout (it can be there before any set is logged). */
export interface WorkoutExercise extends Syncable {
  workoutId: string
  exerciseId: string
  order: number
}

export interface SetEntry extends Syncable {
  workoutId: string
  workoutExerciseId: string
  exerciseId: string
  order: number
  weightKg: number
  reps: number
  /**
   * A planned set, pre-filled but not done yet (ticked off in the workout). Absent means done,
   * which is also what every set from before this field existed is.
   */
  pending?: boolean
  createdAt: number
}

/** True for a set that was actually done: ticked off, with at least one rep. */
export function isDone(s: Pick<SetEntry, 'pending' | 'reps'>): boolean {
  return !s.pending && s.reps > 0
}

/** A saved list of exercises to start a workout from ("Treino A", "Pernas"…). */
export interface Routine extends Syncable {
  name: string
  exerciseIds: string[]
  createdAt: number
}

export type WeightUnit = 'kg' | 'lb'
