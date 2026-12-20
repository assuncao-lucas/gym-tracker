import { detectLanguage, LANGUAGES, type Language } from './translate'

export const LANG_KEY = 'gym-tracker.lang'

/** The language chosen in Settings, else the browser's. */
export function savedLanguage(): Language {
  const saved = localStorage.getItem(LANG_KEY)
  if (saved && (LANGUAGES as readonly string[]).includes(saved)) return saved as Language
  return detectLanguage(navigator.languages ?? [navigator.language])
}
