import { planFor } from './routineImport'
import { isDone, type ExerciseTarget, type Routine, type SetEntry, type WorkoutExercise } from './types'

/** A routine's planned loads or reps for one exercise, and what they would become after a workout. */
export interface PlanChange {
  routineId: string
  exerciseId: string
  field: 'weightsPlan' | 'repsPlan'
  before: number[]
  after: number[]
}

/**
 * A plan raised by what was done: each planned set (number > 0) that was done heavier, or with
 * more reps, takes the new number; nothing ever goes down, and unplanned sets (0) stay unplanned.
 * One number for every set stays one number when the sets all end up the same. Undefined when
 * nothing would change.
 */
export function raisedPlan(plan: readonly number[] | undefined, done: readonly number[]): number[] | undefined {
  if (!plan?.some((n) => n > 0) || done.length === 0) return undefined
  const length = plan.length === 1 ? done.length : plan.length
  const after = Array.from({ length }, (_, i) => {
    const planned = planFor(plan, i)
    return planned > 0 && i < done.length ? Math.max(planned, done[i]) : planned
  })
  if (after.every((n, i) => n === planFor(plan, i))) return undefined
  return plan.length === 1 && after.every((n) => n === after[0]) ? [after[0]] : after
}

/**
 * What a finished workout would change in the plans of the routines it was loaded from: for each
 * exercise that came from a routine still holding it, its planned loads and reps against the sets
 * done (drop sets aside), in the workout's order.
 */
export function planChanges(
  workoutExercises: readonly WorkoutExercise[],
  sets: readonly SetEntry[],
  routines: ReadonlyMap<string, Routine>,
): PlanChange[] {
  const changes: PlanChange[] = []
  for (const we of [...workoutExercises].sort((a, b) => a.order - b.order)) {
    const routine = we.routineId ? routines.get(we.routineId) : undefined
    const target = routine?.targets?.[we.exerciseId]
    if (!routine || routine.deletedAt || !target || !routine.exerciseIds.includes(we.exerciseId)) continue
    const done = sets
      .filter((s) => s.workoutExerciseId === we.id && !s.deletedAt && !s.drop && isDone(s))
      .sort((a, b) => a.order - b.order)
    for (const field of ['weightsPlan', 'repsPlan'] as const) {
      const before = target[field]
      const after = raisedPlan(before, done.map((s) => (field === 'weightsPlan' ? s.weightKg : s.reps)))
      if (before && after) changes.push({ routineId: routine.id, exerciseId: we.exerciseId, field, before, after })
    }
  }
  return changes
}

/** One number for every set when they are all the same, else one per set; none when all are 0. */
function compactPlan(values: readonly number[]): number[] | undefined {
  if (!values.some((n) => n > 0)) return undefined
  return values.every((n) => n === values[0]) ? [values[0]] : [...values]
}

/**
 * The prescription a workout's sets make for an exercise saved as a routine: as many sets as were
 * done, their reps and loads, and the drop sets (after each set, or after the last one, when they
 * fall that way). Undefined when no set was done. The exercise's own prescription, if it had one,
 * keeps its rest and notes.
 */
export function targetFromSets(sets: readonly SetEntry[], base?: ExerciseTarget): ExerciseTarget | undefined {
  const done = sets.filter((s) => !s.deletedAt && isDone(s)).sort((a, b) => a.order - b.order)
  // each set done with the drop sets that followed it
  const rounds: { set: SetEntry; drops: number }[] = []
  for (const s of done) {
    if (s.drop && rounds.length) rounds[rounds.length - 1].drops++
    else if (!s.drop) rounds.push({ set: s, drops: 0 })
  }
  if (rounds.length === 0) return undefined
  const target: ExerciseTarget = {
    ...(base?.restSeconds !== undefined && { restSeconds: base.restSeconds }),
    ...(base?.notes && { notes: base.notes }),
    sets: rounds.length,
  }
  const repsPlan = compactPlan(rounds.map((r) => r.set.reps))
  const weightsPlan = compactPlan(rounds.map((r) => r.set.weightKg))
  if (repsPlan) target.repsPlan = repsPlan
  if (weightsPlan) target.weightsPlan = weightsPlan
  const drops = rounds.map((r) => r.drops)
  const last = drops[drops.length - 1]
  if (rounds.length > 1 && last > 0 && drops.every((d) => d === last)) {
    target.drops = last
    target.dropsOn = 'each'
  } else if (last > 0 && drops.slice(0, -1).every((d) => d === 0)) {
    target.drops = last
  } else {
    target.drops = 0
  }
  return target
}
