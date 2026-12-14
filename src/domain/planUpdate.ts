import { planFor } from './routineImport'
import { isDone, type Routine, type SetEntry, type WorkoutExercise } from './types'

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
