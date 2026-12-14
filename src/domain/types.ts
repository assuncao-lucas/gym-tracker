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
/**
 * What a routine prescribes for one exercise, e.g. from a trainer's sheet: "3 sets · 12 reps ·
 * rest 1:00", or a method in words ("FST7", "1x10, 1x8, 1x6 + 2 drop" in the notes).
 */
export interface ExerciseTarget {
  sets?: number
  /** Reps or a method, as written: "12", "10+drop", "Método 3/7". */
  reps?: string
  restSeconds?: number
  notes?: string
  /**
   * Drop sets after the last set. Absent: as the reps or notes say ("10+drop", "1x6 + 2 drop"),
   * else none; 0 means none even when they mention drops.
   */
  drops?: number
  /** Where the drops go: after the last set only (the default) or after every set. */
  dropsOn?: 'last' | 'each'
  /**
   * Planned reps and loads (kg): one number for every set, or one per set. 0 means not planned
   * (last time's number is used, as without a plan).
   */
  repsPlan?: number[]
  weightsPlan?: number[]
}

export interface WorkoutExercise extends Syncable {
  workoutId: string
  exerciseId: string
  order: number
  /** The routine's prescription, copied when the workout started from it. */
  target?: ExerciseTarget
  /**
   * Exercises next to each other with the same id form a superset: done in turn, with rest only
   * after the group's last exercise.
   */
  supersetId?: string
  /** The routine it came from, when the workout loaded one (to offer updating its plan). */
  routineId?: string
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
  /** A drop set: done right after the set before it, lighter and with no rest in between. */
  drop?: boolean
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
  /** Prescription per exercise id, for some or all of `exerciseIds`. */
  targets?: Record<string, ExerciseTarget>
  /** Supersets: runs of consecutive exercise ids done in turn (see WorkoutExercise.supersetId). */
  supersets?: string[][]
  /** Exercises created when the routine was imported, offered for removal with it. */
  importedExerciseIds?: string[]
  /** The days of the week it is planned for, every week: 0 Sunday … 6 Saturday (as Date.getDay). */
  weekdays?: number[]
  /** The weekly plan repeats until this day (its start, local time, in ms); absent: every week. */
  planUntil?: number
  createdAt: number
}

export type WeightUnit = 'kg' | 'lb'
