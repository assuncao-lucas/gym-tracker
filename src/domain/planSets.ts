// The sets a routine's exercise starts with: last time's, shaped by the routine's prescription.
import { weightForOtherReps } from './calc'
import { planFor, plannedDrops, plannedReps } from './routineImport'
import { dropWeight } from './superset'
import type { ExerciseTarget } from './types'

export interface PlannedSet {
  weightKg: number
  reps: number
  drop?: boolean
}

/**
 * An exercise's planned sets: its prescribed number of sets (or as many as last time), each with
 * last time's weight and reps (or else the prescribed reps), the routine's planned reps and loads
 * winning over last time's, and its drop sets. `lastTime`: the sets of the last workout with it,
 * in order.
 */
export function planSets(target: ExerciseTarget | undefined, lastTime: readonly PlannedSet[], stepKg: number): PlannedSet[] {
  // last time's sets, each with the drop sets that followed it
  const rounds: { set: PlannedSet; drops: PlannedSet[] }[] = []
  for (const p of lastTime) {
    if (p.drop && rounds.length) rounds[rounds.length - 1].drops.push(p)
    else rounds.push({ set: p, drops: [] })
  }
  const perSet = Math.max(target?.repsPlan?.length ?? 0, target?.weightsPlan?.length ?? 0)
  const count = target?.sets ?? Math.max(rounds.length, perSet > 1 ? perSet : 0, 1)
  const reps = plannedReps(target, count)
  // A prescription with drop sets (its own number, or "10+drop" in its reps) puts them after
  // the last set, at last time's drop weights when there were any; otherwise last time's drops
  // come back where they were.
  const prescribedDrops = target ? plannedDrops(target) : 0
  const byPrescription = target !== undefined && (target.drops !== undefined || prescribedDrops > 0)
  const plan: PlannedSet[] = Array.from({ length: count }, (_, i) => {
    const round = rounds[Math.min(i, rounds.length - 1)]
    if (!round) return [{ weightKg: 0, reps: reps[i] }]
    const drops = !byPrescription && i < rounds.length ? round.drops.map((d) => ({ weightKg: d.weightKg, reps: d.reps, drop: true })) : []
    return [{ weightKg: round.set.weightKg, reps: round.set.reps }, ...drops]
  }).flat()
  // the routine's planned reps and loads win over last time's numbers
  // (planned reps other than last time's, with no planned load, move last time's load to the
  // same effort at the new reps)
  let main = 0
  for (const set of plan) {
    if (set.drop) continue
    const reps = planFor(target?.repsPlan, main)
    const weightKg = planFor(target?.weightsPlan, main)
    if (reps && !weightKg) set.weightKg = weightForOtherReps(set.weightKg, set.reps, reps, stepKg)
    set.reps = reps || set.reps
    set.weightKg = weightKg || set.weightKg
    main++
  }
  if (byPrescription && prescribedDrops > 0) {
    // after every set, or after the last one; each drop at last time's weight for that place
    const each = target.dropsOn === 'each'
    const withDrops: typeof plan = []
    plan.forEach((set, i) => {
      withDrops.push(set)
      if (!each && i < plan.length - 1) return
      const lastDrops = (each ? rounds[Math.min(i, rounds.length - 1)] : rounds.at(-1))?.drops ?? []
      let previous = set
      for (let k = 0; k < prescribedDrops; k++) {
        const before = lastDrops[k]
        const drop = { weightKg: before?.weightKg ?? dropWeight(previous.weightKg, stepKg), reps: before?.reps ?? previous.reps, drop: true }
        withDrops.push(drop)
        previous = drop
      }
    })
    plan.splice(0, plan.length, ...withDrops)
  }
  return plan
}
