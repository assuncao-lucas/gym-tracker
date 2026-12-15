import { repo } from '../data/instance'

/** The folded exercise cards of the workout in progress (kept when leaving the tab or closing the app). */
const COLLAPSED_KEY = 'gym-tracker.collapsed'

export function loadCollapsed(workoutId: string): Set<string> {
  try {
    const saved = JSON.parse(localStorage.getItem(COLLAPSED_KEY) ?? 'null') as { workoutId: string; ids: string[] } | null
    return new Set(saved?.workoutId === workoutId ? saved.ids : [])
  } catch {
    return new Set()
  }
}

export function saveCollapsed(workoutId: string, ids: ReadonlySet<string>) {
  localStorage.setItem(COLLAPSED_KEY, JSON.stringify({ workoutId, ids: [...ids] }))
}

/** The open workout screen, told when its cards were all folded from outside. */
const listeners = new Set<(workoutId: string) => void>()

export function onFoldAll(listener: (workoutId: string) => void): () => void {
  listeners.add(listener)
  return () => listeners.delete(listener)
}

/** Every card of a workout folded, so a routine just loaded shows as a tidy list of its exercises. */
async function foldAll(workoutId: string) {
  const ids = new Set((await repo.workoutExercises(workoutId)).map((we) => we.id))
  saveCollapsed(workoutId, ids)
  for (const listener of listeners) listener(workoutId)
}

/** Starts a workout from a routine, its cards folded. */
export async function startRoutineFolded(routineId: string, stepKg: number) {
  const workout = await repo.startRoutine(routineId, stepKg)
  await foldAll(workout.id)
  return workout
}

/** Loads a routine into an empty workout, its cards folded. */
export async function loadRoutineFolded(workoutId: string, routineId: string, stepKg: number) {
  await repo.loadRoutine(workoutId, routineId, stepKg)
  await foldAll(workoutId)
}
