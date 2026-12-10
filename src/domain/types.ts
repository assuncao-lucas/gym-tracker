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
  createdAt: number
}

export type WeightUnit = 'kg' | 'lb'
