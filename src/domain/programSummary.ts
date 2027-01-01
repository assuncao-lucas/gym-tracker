// A plan's summary over a period (or any period's, with no plan): its workouts, and how each
// exercise went from its first session in the period to its last.
import { calendarWeeks } from './programs'
import { markPersonalRecords, withRecordsBefore, type SessionSummary } from './progress'

type Lift = { weightKg: number; reps: number }

export interface ProgramWorkout {
  startedAt: number
  /** The plan's routines it was loaded from (none: a workout with some of the plan's exercises). */
  routineIds: readonly string[]
  /** The exercises with a set done in it. */
  exerciseIds: readonly string[]
  sets: number
  volumeKg: number
}

export interface Totals {
  workouts: number
  sets: number
  volumeKg: number
}

export interface ExerciseProgress {
  exerciseId: string
  /** Workouts with it in the period. */
  sessions: number
  /**
   * What is compared: the estimated 10RM (its best set, by load and reps), or for an exercise done
   * without a load, the most reps.
   */
  kind: 'e1rm' | 'reps'
  /** Its best set in the first and in the last of those workouts (the same with only one). */
  first?: Lift
  last?: Lift
  /** From the first to the last, in percent (with two workouts or more). */
  changePct?: number
  /** Workouts in the period in which it set a record. */
  records: number
}

export interface ProgramSummary {
  totals: Totals
  /** Workouts per calendar week over the period (the current week counts as one). */
  perWeek: number
  /** Each routine's exercises (an exercise in two of them, under the first), the largest rise first. */
  routines: { routineId: string; exercises: ExerciseProgress[] }[]
  /** The exercises done in the period's workouts that none of the routines has, the largest rise first. */
  others: ExerciseProgress[]
}

function totalsOf(workouts: readonly ProgramWorkout[], from: number, to: number): Totals {
  const inside = workouts.filter((w) => w.startedAt >= from && w.startedAt < to)
  return {
    workouts: inside.length,
    sets: inside.reduce((n, w) => n + w.sets, 0),
    volumeKg: inside.reduce((n, w) => n + w.volumeKg, 0),
  }
}

/** The most reps in one set, the earliest such set. */
function mostReps(s: SessionSummary): Lift {
  return s.sets.reduce((best, x) => (x.reps > best.reps ? x : best), s.sets[0])
}

export function exerciseProgress(exerciseId: string, summaries: readonly SessionSummary[], from: number, to: number): ExerciseProgress {
  const withBefore = withRecordsBefore(summaries).filter(({ session }) => session.date >= from && session.date < to)
  const inside = withBefore.map(({ session }) => session)
  const records = withBefore.filter(({ session, before }) => markPersonalRecords(session.sets, before).some((k) => k.length > 0)).length
  const lift = (l: Lift) => ({ weightKg: l.weightKg, reps: l.reps })
  const weighted = inside.filter((s) => s.bestE1rmSet)
  if (weighted.length > 0) {
    const first = weighted[0]
    const last = weighted[weighted.length - 1]
    return {
      exerciseId,
      sessions: inside.length,
      kind: 'e1rm',
      first: lift(first.bestE1rmSet!),
      last: lift(last.bestE1rmSet!),
      ...(weighted.length > 1 && { changePct: (last.bestE1rmKg / first.bestE1rmKg - 1) * 100 }),
      records,
    }
  }
  if (inside.length === 0) return { exerciseId, sessions: 0, kind: 'e1rm', records }
  const first = mostReps(inside[0])
  const last = mostReps(inside[inside.length - 1])
  return {
    exerciseId,
    sessions: inside.length,
    kind: 'reps',
    first: lift(first),
    last: lift(last),
    ...(inside.length > 1 && { changePct: (last.reps / first.reps - 1) * 100 }),
    records,
  }
}

export function programSummary(input: {
  routines: readonly { id: string; exerciseIds: readonly string[] }[]
  summariesByExercise: ReadonlyMap<string, readonly SessionSummary[]>
  workouts: readonly ProgramWorkout[]
  from: number
  to: number
  weekStart: 0 | 1
}): ProgramSummary {
  const { from, to } = input
  const seen = new Set<string>()
  const progressOf = (ids: readonly string[]) =>
    ids
      .filter((id) => !seen.has(id) && (seen.add(id), true))
      .map((id) => exerciseProgress(id, input.summariesByExercise.get(id) ?? [], from, to))
      // the largest rise first; then those with no change to tell, then those not done
      .map((e, i) => ({ e, i }))
      .sort((a, b) => rank(b.e) - rank(a.e) || a.i - b.i)
      .map(({ e }) => e)
  const routines = input.routines.map((r) => ({ routineId: r.id, exercises: progressOf(r.exerciseIds) }))
  const others = progressOf(input.workouts.filter((w) => w.startedAt >= from && w.startedAt < to).flatMap((w) => w.exerciseIds))
  const totals = totalsOf(input.workouts, from, to)
  return {
    totals,
    perWeek: totals.workouts / calendarWeeks(from, to, input.weekStart),
    routines,
    others,
  }
}

/** For sorting: a rise by its size, then no change to tell (one workout), then not done. */
function rank(e: ExerciseProgress): number {
  if (e.changePct !== undefined) return e.changePct
  return e.sessions > 0 ? -1e6 : -2e6
}
