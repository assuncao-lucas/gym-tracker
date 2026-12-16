// What one finished workout achieved: totals, muscle groups, and how each exercise compares with
// the times before it (weight records, raises, drops).
import { markPersonalRecords, personalRecords, repsToBeat, summarizeSession, type Session } from './progress'
import type { MuscleGroup, SetEntry, Workout } from './types'

type Lift = Pick<SetEntry, 'weightKg' | 'reps'>

/**
 * How an exercise did against before: a new all-time record (as the workout's PR badges count them:
 * the heaviest weight, or the best estimated 1RM, e.g. more reps at a weight), or else its top weight
 * above last time, the same, below, or done for the first time.
 */
export type Change = 'record' | 'up' | 'same' | 'down' | 'first'

export interface ExerciseOutcome {
  exerciseId: string
  sets: number
  topWeightKg: number
  volumeKg: number
  change: Change
  /** The top weight last time, when there was a last time. */
  lastTopWeightKg?: number
  /** For a weight record: the heaviest weight before this workout, which it beat. */
  recordBeforeKg?: number
  /** For a record of the estimated 1RM only: the best set before, and the set that beat it. */
  e1rmRecord?: { before: Lift; now: Lift }
  /** For a reps record only (the most reps at a weight): the record before, and the set that beat it. */
  repsRecord?: { before: Lift; now: Lift }
}

export interface WorkoutSummary {
  workoutId: string
  startedAt: number
  minutes: number
  sets: number
  volumeKg: number
  exercises: ExerciseOutcome[]
  /** Muscle groups worked, most sets first. */
  muscleGroups: { group: MuscleGroup; sets: number }[]
}

/**
 * Summarizes a finished workout.
 * @param exercises the workout's exercises in order, with their done sets in this workout
 * @param before each exercise's sessions in finished workouts started before this one
 */
export function summarizeWorkout(
  workout: Pick<Workout, 'id' | 'startedAt' | 'finishedAt'>,
  exercises: readonly { exerciseId: string; muscleGroup: MuscleGroup; sets: readonly Lift[] }[],
  before: ReadonlyMap<string, readonly Session[]>,
): WorkoutSummary {
  const outcomes: ExerciseOutcome[] = []
  const groups = new Map<MuscleGroup, number>()
  for (const { exerciseId, muscleGroup, sets } of exercises) {
    const now = summarizeSession({ workoutId: workout.id, date: workout.startedAt, sets: [...sets] })
    if (!now) continue // nothing done
    groups.set(muscleGroup, (groups.get(muscleGroup) ?? 0) + now.sets.length)
    const past = (before.get(exerciseId) ?? [])
      .map(summarizeSession)
      .filter((s) => !!s)
      .sort((a, b) => a.date - b.date)
    const outcome: ExerciseOutcome = {
      exerciseId,
      sets: now.sets.length,
      topWeightKg: now.topWeightKg,
      volumeKg: now.volumeKg,
      change: 'first',
    }
    if (past.length > 0) {
      const last = past[past.length - 1].topWeightKg
      const records = personalRecords(past)
      const marks = markPersonalRecords(now.sets, records)
      outcome.lastTopWeightKg = last
      if (marks.some((k) => k.includes('weight'))) {
        outcome.change = 'record'
        outcome.recordBeforeKg = records.heaviest?.weightKg
      } else if (marks.some((k) => k.includes('e1rm')) && records.bestE1rm) {
        outcome.change = 'record'
        const best = now.sets.filter((_, i) => marks[i].includes('e1rm')).at(-1)!
        outcome.e1rmRecord = { before: records.bestE1rm.set, now: best }
      } else if (marks.some((k) => k.includes('reps'))) {
        const best = now.sets.filter((_, i) => marks[i].includes('reps')).at(-1)!
        const beaten = repsToBeat(records.reps, best.weightKg)
        outcome.change = 'record'
        if (beaten) outcome.repsRecord = { before: { weightKg: beaten.weightKg, reps: beaten.reps }, now: best }
      } else {
        outcome.change = now.topWeightKg > last ? 'up' : now.topWeightKg < last ? 'down' : 'same'
      }
    }
    outcomes.push(outcome)
  }
  return {
    workoutId: workout.id,
    startedAt: workout.startedAt,
    minutes: Math.max(1, Math.round(((workout.finishedAt ?? workout.startedAt) - workout.startedAt) / 60000)),
    sets: outcomes.reduce((sum, o) => sum + o.sets, 0),
    volumeKg: outcomes.reduce((sum, o) => sum + o.volumeKg, 0),
    exercises: outcomes,
    muscleGroups: [...groups].map(([group, sets]) => ({ group, sets })).sort((a, b) => b.sets - a.sets),
  }
}
