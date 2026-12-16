import { repo } from '../data/instance'

/** The folded exercise cards of the workout in progress (kept when leaving the tab or closing the app). */
const COLLAPSED_KEY = 'gym-tracker.collapsed'

/** What is saved, as text (a snapshot for useSyncExternalStore: the same text is the same state). */
export function collapsedSnapshot(): string {
  return localStorage.getItem(COLLAPSED_KEY) ?? ''
}

/** The folded cards of a workout, from a snapshot (none when it holds another workout's). */
export function parseCollapsed(raw: string, workoutId: string): Set<string> {
  try {
    const saved = JSON.parse(raw || 'null') as { workoutId: string; ids: string[] } | null
    return new Set(saved?.workoutId === workoutId ? saved.ids : [])
  } catch {
    return new Set()
  }
}

/** The open workout screen, told whenever the folded cards change. */
const listeners = new Set<() => void>()

export function subscribeCollapsed(listener: () => void): () => void {
  listeners.add(listener)
  return () => listeners.delete(listener)
}

export function saveCollapsed(workoutId: string, ids: ReadonlySet<string>) {
  localStorage.setItem(COLLAPSED_KEY, JSON.stringify({ workoutId, ids: [...ids] }))
  for (const listener of listeners) listener()
}

/** Every card of a workout folded, so a routine just loaded shows as a tidy list of its exercises. */
async function foldAll(workoutId: string) {
  const ids = new Set((await repo.workoutExercises(workoutId)).map((we) => we.id))
  saveCollapsed(workoutId, ids)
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
