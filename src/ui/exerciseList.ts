import { MUSCLE_GROUPS, type Exercise, type MuscleGroup } from '../domain/types'
import { normalizeForSearch } from '../i18n/translate'
import type { Prefs } from '../prefsContext'

export function matchesSearch(prefs: Prefs, exercise: Exercise, query: string): boolean {
  const q = normalizeForSearch(query)
  return q === '' || normalizeForSearch(prefs.exName(exercise)).includes(q)
}

/** Exercises grouped by muscle group (in a fixed order), each group sorted by name in the current language. */
export function groupByMuscle(prefs: Prefs, exercises: readonly Exercise[]): [MuscleGroup, Exercise[]][] {
  const collator = new Intl.Collator(prefs.lang, { sensitivity: 'base' })
  return MUSCLE_GROUPS.map((group): [MuscleGroup, Exercise[]] => [
    group,
    exercises.filter((e) => e.muscleGroup === group).sort((a, b) => collator.compare(prefs.exName(a), prefs.exName(b))),
  ]).filter(([, list]) => list.length > 0)
}

/** Search text turned into a starting name for a new exercise: "supino smith" → "Supino smith". */
export function nameFromSearch(query: string): string {
  const q = query.trim()
  return q.charAt(0).toLocaleUpperCase() + q.slice(1)
}
