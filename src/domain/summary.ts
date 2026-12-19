// What one finished workout achieved: totals, muscle groups, and how each exercise compares with
// the times before it (weight records, raises, drops).
import { addRepsAt, markPersonalRecords, personalRecords, repsToBeat, summarizeSession, type Session } from './progress'
import type { MuscleGroup, SetEntry, Workout } from './types'

type Lift = Pick<SetEntry, 'weightKg' | 'reps'>

/** Estimated 10RMs closer than this (kg) are the same. */
const EPS = 0.01

/**
 * How an exercise did against before: a new all-time record (as the workout's PR badges count them:
 * the best estimated 10RM, or more reps at a weight), or else against last time, above, the same or
 * below (by the best estimated 10RM, so fewer kilos for more reps can still be a step up; by the top
 * weight when either time had no set of enough reps for it), or done for the first time.
 */
export type Change = 'record' | 'up' | 'same' | 'down' | 'first'

export interface ExerciseOutcome {
  exerciseId: string
  sets: number
  /** The sets done, in order. */
  lifts: Lift[]
  topWeightKg: number
  volumeKg: number
  change: Change
  /** The top weight last time, when there was a last time. */
  lastTopWeightKg?: number
  /** Compared by the estimated 10RM (see Change): the best set last time, and now. */
  bestSets?: { before: Lift; now: Lift }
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
      lifts: now.sets.map(({ weightKg, reps }) => ({ weightKg, reps })),
      topWeightKg: now.topWeightKg,
      volumeKg: now.volumeKg,
      change: 'first',
    }
    if (past.length > 0) {
      const last = past[past.length - 1].topWeightKg
      const records = personalRecords(past)
      const marks = markPersonalRecords(now.sets, records)
      outcome.lastTopWeightKg = last
      if (marks.some((k) => k.includes('e1rm')) && records.bestE1rm) {
        outcome.change = 'record'
        const best = now.sets.filter((_, i) => marks[i].includes('e1rm')).at(-1)!
        outcome.e1rmRecord = { before: records.bestE1rm.set, now: best }
      } else if (marks.some((k) => k.includes('reps'))) {
        const at = marks.findLastIndex((k) => k.includes('reps'))
        const best = now.sets[at]
        // a weight never lifted before today: the record it beat was set earlier in this workout
        const beaten =
          repsToBeat(records.reps, best.weightKg) ??
          repsToBeat(now.sets.slice(0, at).reduce((list, s) => addRepsAt(list, s, 0), records.reps ?? []), best.weightKg)
        outcome.change = 'record'
        if (beaten) outcome.repsRecord = { before: { weightKg: beaten.weightKg, reps: beaten.reps }, now: best }
      } else {
        const previous = past[past.length - 1]
        if (now.bestE1rmSet && previous.bestE1rmSet) {
          const diff = now.bestE1rmKg - previous.bestE1rmKg
          outcome.change = diff > EPS ? 'up' : diff < -EPS ? 'down' : 'same'
          outcome.bestSets = { before: previous.bestE1rmSet, now: now.bestE1rmSet }
        } else {
          outcome.change = now.topWeightKg > last ? 'up' : now.topWeightKg < last ? 'down' : 'same'
        }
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
