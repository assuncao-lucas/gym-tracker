import type { Exercise } from '../domain/types'
import { nameDifference, nameOverlap } from '../domain/similarity'
import { en, type MessageKey, type Messages } from './en'
import { es } from './es'
import { fr } from './fr'
import { ptBR } from './ptBR'

export const LANGUAGES = ['en', 'pt-BR', 'fr', 'es'] as const
export type Language = (typeof LANGUAGES)[number]

export const LANGUAGE_LABELS: Record<Language, string> = {
  en: 'English',
  'pt-BR': 'Português (Brasil)',
  fr: 'Français',
  es: 'Español',
}

const DICTIONARIES: Record<Language, Messages> = { en, 'pt-BR': ptBR, fr, es }

/** Portuguese if any browser language is pt-*, else the first of French or Spanish listed, else English. */
export function detectLanguage(browserLanguages: readonly string[]): Language {
  const langs = browserLanguages.map((l) => l.toLowerCase())
  if (langs.some((l) => l.startsWith('pt'))) return 'pt-BR'
  const other = langs.find((l) => l.startsWith('fr') || l.startsWith('es'))
  return other?.startsWith('fr') ? 'fr' : other ? 'es' : 'en'
}

export type Params = Record<string, string | number>

export function translate(lang: Language, key: MessageKey, params?: Params): string {
  const template = DICTIONARIES[lang][key] ?? en[key]
  if (!params) return template
  return template.replace(/\{(\w+)\}/g, (match, name: string) =>
    name in params ? String(params[name]) : match,
  )
}

export function isMessageKey(key: string): key is MessageKey {
  return key in en
}

/** The name shown for an exercise: the user's name if set, else the translated built-in name. */
export function exerciseName(lang: Language, exercise: Pick<Exercise, 'name' | 'builtinKey'>): string {
  if (exercise.name) return exercise.name
  const key = `exercise.${exercise.builtinKey}`
  return isMessageKey(key) ? translate(lang, key) : (exercise.builtinKey ?? '?')
}

/** Lower-case, accent-free form used for search and duplicate checks ("Supino" matches "supíno"). */
export function normalizeForSearch(text: string): string {
  return text
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .trim()
}

/**
 * An existing exercise whose name matches `name` in any language (ignoring case and accents),
 * so "Supino reto com barra" is caught as a duplicate of the built-in Bench Press even in English.
 */
export function findExerciseNamed<E extends Pick<Exercise, 'id' | 'name' | 'builtinKey'>>(
  exercises: readonly E[],
  name: string,
  exceptId?: string,
): E | undefined {
  const wanted = normalizeForSearch(name)
  return exercises.find(
    (e) => e.id !== exceptId && LANGUAGES.some((lang) => normalizeForSearch(exerciseName(lang, e)) === wanted),
  )
}

/**
 * Exercises whose name looks like one of `names` in any language, closest first, at most `limit`:
 * near-identical names (nameDifference), then names with words more or less (nameOverlap). Exact matches count too; `exceptIds` are left out.
 */
export function findSimilarExercises<E extends Pick<Exercise, 'id' | 'name' | 'builtinKey'>>(
  exercises: readonly E[],
  names: readonly string[],
  exceptIds: ReadonlySet<string> = new Set(),
  limit = 3,
): E[] {
  const scored: [E, number][] = []
  for (const e of exercises) {
    if (exceptIds.has(e.id)) continue
    let best: number | undefined
    for (const lang of LANGUAGES) {
      for (const name of names) {
        const other = exerciseName(lang, e)
        // near-identical names first, then names with a word more or less
        const near = nameDifference(name, other)
        const overlap = near === undefined ? nameOverlap(name, other) : undefined
        const d = near ?? (overlap === undefined ? undefined : 100 + overlap)
        if (d !== undefined && (best === undefined || d < best)) best = d
      }
    }
    if (best !== undefined) scored.push([e, best])
  }
  return scored.sort((a, b) => a[1] - b[1]).slice(0, limit).map(([e]) => e)
}
