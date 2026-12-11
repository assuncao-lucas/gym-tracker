import type { Exercise } from '../domain/types'
import { en, type MessageKey, type Messages } from './en'
import { fr } from './fr'
import { ptBR } from './ptBR'

export const LANGUAGES = ['en', 'pt-BR', 'fr'] as const
export type Language = (typeof LANGUAGES)[number]

export const LANGUAGE_LABELS: Record<Language, string> = {
  en: 'English',
  'pt-BR': 'Português (Brasil)',
  fr: 'Français',
}

const DICTIONARIES: Record<Language, Messages> = { en, 'pt-BR': ptBR, fr }

/** Portuguese if any browser language is pt-*, else French if any is fr-*, else English. */
export function detectLanguage(browserLanguages: readonly string[]): Language {
  const has = (prefix: string) => browserLanguages.some((l) => l.toLowerCase().startsWith(prefix))
  return has('pt') ? 'pt-BR' : has('fr') ? 'fr' : 'en'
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
