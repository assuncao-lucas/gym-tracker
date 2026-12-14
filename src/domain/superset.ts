// Supersets (exercises done in turn) and drop sets: how they are stored and when rest starts.
import type { SetEntry, WorkoutExercise } from './types'

/**
 * Whether each exercise is linked to the next one, from groups of exercise ids (a routine's
 * `supersets`). Only neighbours in the same group are linked. One entry per gap: ids.length - 1.
 */
export function linksFromGroups(ids: readonly string[], groups: readonly (readonly string[])[] | undefined): boolean[] {
  const groupOf = new Map<string, number>()
  groups?.forEach((g, k) => g.forEach((id) => groupOf.set(id, k)))
  return ids.slice(1).map((id, i) => groupOf.has(id) && groupOf.get(id) === groupOf.get(ids[i]))
}

/** The groups of two or more linked neighbours. */
export function groupsFromLinks(ids: readonly string[], links: readonly boolean[]): string[][] {
  const groups: string[][] = []
  let run: string[] = []
  ids.forEach((id, i) => {
    run.push(id)
    if (!links[i]) {
      if (run.length > 1) groups.push(run)
      run = []
    }
  })
  return groups
}

/** Whether each exercise of a workout (in order) is linked to the next one. */
export function linksFromSupersetIds(items: readonly Pick<WorkoutExercise, 'supersetId'>[]): boolean[] {
  return items.slice(1).map((we, i) => we.supersetId !== undefined && we.supersetId === items[i].supersetId)
}

/**
 * The superset id each exercise should have for these links: one per run of two or more (the
 * run's first existing id is kept), none for an exercise on its own.
 */
export function supersetIdsFor(
  items: readonly Pick<WorkoutExercise, 'id' | 'supersetId'>[],
  links: readonly boolean[],
  newId: () => string,
): Map<string, string | undefined> {
  const result = new Map<string, string | undefined>()
  const used = new Set<string>()
  let run: Pick<WorkoutExercise, 'id' | 'supersetId'>[] = []
  items.forEach((item, i) => {
    run.push(item)
    if (links[i]) return
    let id: string | undefined
    if (run.length > 1) {
      id = run.map((r) => r.supersetId).find((x) => x !== undefined && !used.has(x)) ?? newId()
      used.add(id)
    }
    for (const r of run) result.set(r.id, id)
    run = []
  })
  return result
}

/** Where an exercise sits in its superset, if it is in one. */
export interface SupersetPlace {
  first: boolean
  last: boolean
}

export function supersetPlaces(links: readonly boolean[]): (SupersetPlace | undefined)[] {
  const n = links.length + 1
  return Array.from({ length: n }, (_, i) => {
    const before = i > 0 && links[i - 1]
    const after = i < n - 1 && links[i]
    return before || after ? { first: !before, last: !after } : undefined
  })
}

const byOrder = (a: { order: number }, b: { order: number }) => a.order - b.order

/**
 * Whether ticking off this set starts the rest timer. Not when a planned drop set follows it, nor
 * in the middle of a superset's round: rest comes once every exercise of the superset has done this
 * round's set (or has no set left to do), in whatever order they were done.
 */
export function restsAfter(set: SetEntry, sets: readonly SetEntry[], workoutExercises: readonly WorkoutExercise[]): boolean {
  const mine = sets.filter((s) => s.workoutExerciseId === set.workoutExerciseId).sort(byOrder)
  const next = mine[mine.findIndex((s) => s.id === set.id) + 1]
  if (next?.drop && next.pending) return false
  // the round: this set's place among the exercise's sets (drop sets go with the set before them)
  const round = mine.filter((s) => !s.drop && s.order <= set.order).length
  const ordered = [...workoutExercises].sort(byOrder)
  const links = linksFromSupersetIds(ordered)
  const at = ordered.findIndex((we) => we.id === set.workoutExerciseId)
  if (at < 0) return true
  let first = at
  while (first > 0 && links[first - 1]) first--
  let last = at
  while (links[last]) last++
  for (const other of ordered.slice(first, last + 1)) {
    if (other.id === set.workoutExerciseId) continue
    const main = sets.filter((s) => s.workoutExerciseId === other.id && !s.drop && !s.deletedAt)
    const done = main.filter((s) => !s.pending).length
    const left = main.some((s) => s.pending && s.reps > 0)
    if (done < round && left) return false
  }
  return true
}

/** The rest after a superset's round: the prescription of its last exercise, else this one's. */
export function restSecondsAfter(workoutExerciseId: string, workoutExercises: readonly WorkoutExercise[]): number | undefined {
  const ordered = [...workoutExercises].sort(byOrder)
  const links = linksFromSupersetIds(ordered)
  let j = ordered.findIndex((we) => we.id === workoutExerciseId)
  if (j < 0) return undefined
  const own = ordered[j].target?.restSeconds
  while (links[j]) j++
  return ordered[j].target?.restSeconds ?? own
}

/** A drop set's weight: about 20% lighter, rounded down to a plate step (never below zero). */
export function dropWeight(weightKg: number, stepKg: number): number {
  const target = weightKg * 0.8
  const rounded = Math.floor(target / stepKg + 1e-9) * stepKg
  return Math.max(0, rounded >= weightKg ? weightKg - stepKg : rounded)
}

/** One exercise's part of a superset round: its set for the round and the drops right after it. */
export interface RoundPart {
  workoutExerciseId: string
  sets: SetEntry[]
}

/** A round of a superset: each exercise's set for it, in the superset's order. */
export interface Round {
  n: number
  parts: RoundPart[]
}

/**
 * The rounds of a superset, done in turn: round n holds each exercise's n-th set (with its drops).
 * When the exercises have different numbers of sets, the extra rounds hold only those still with one.
 */
export function supersetRounds(members: readonly { id: string; sets: readonly SetEntry[] }[]): Round[] {
  const per = members.map((m) => {
    const groups: SetEntry[][] = []
    for (const s of [...m.sets].sort(byOrder)) {
      const last = groups.at(-1)
      if (s.drop && last) last.push(s)
      else groups.push([s])
    }
    return groups
  })
  const count = Math.max(0, ...per.map((g) => g.length))
  return Array.from({ length: count }, (_, r) => ({
    n: r + 1,
    parts: members.flatMap((m, j) => (per[j][r] ? [{ workoutExerciseId: m.id, sets: per[j][r] }] : [])),
  }))
}

/** Every set of the round ticked off. */
export function roundDone(round: Round): boolean {
  return round.parts.every((p) => p.sets.every((s) => !s.pending))
}

/** Every set of the round has reps filled in: it can be ticked off. */
export function roundReady(round: Round): boolean {
  return round.parts.every((p) => p.sets.every((s) => s.reps > 0))
}
