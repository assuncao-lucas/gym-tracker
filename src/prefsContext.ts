import { createContext, useContext } from 'react'
import type { Exercise, WeightUnit } from './domain/types'
import type { MessageKey } from './i18n/en'
import type { Language, Params } from './i18n/translate'
import type { CatId, CatStage } from './cats'
import type { Appearance, Theme } from './theme'

/** The rest lengths offered in Settings, in seconds. */
export const REST_OPTIONS = [60, 90, 120, 180, 240] as const

export interface Prefs {
  lang: Language
  unit: WeightUnit
  setLang(lang: Language): void
  setUnit(unit: WeightUnit): void
  t(key: MessageKey, params?: Params): string
  exName(exercise: Pick<Exercise, 'name' | 'builtinKey'>): string
  /** A number in the current language (decimal comma in Portuguese). */
  num(value: number, maxDecimals?: number): string
  /** A weight stored in kg, converted and formatted with its unit, e.g. "82,5 kg". */
  weight(kg: number, maxDecimals?: number): string
  /** A weight stored in kg as a bare number in the display unit, e.g. "82,5". */
  weightValue(kg: number): string
  /** Default rest between sets, in seconds, and whether ticking a set off starts it. */
  restSeconds: number
  setRestSeconds(seconds: number): void
  restAuto: boolean
  setRestAuto(on: boolean): void
  /** Whether a finished exercise moves up, after the others already done. */
  doneToTop: boolean
  setDoneToTop(on: boolean): void
  theme: Theme
  setTheme(theme: Theme): void
  appearance: Appearance
  setAppearance(appearance: Appearance): void
  /** Whose coat the mascot wears. */
  cat: CatId
  setCat(cat: CatId): void
  /** Where the cat shows during a workout (see CAT_STAGES). */
  catStage: CatStage
  setCatStage(stage: CatStage): void
  /** When the last backup file was saved (this device), if ever. */
  lastBackupAt: number | undefined
  markBackedUp(at: number): void
  time(epochMs: number): string
  date(epochMs: number): string
}

export const PrefsContext = createContext<Prefs | null>(null)

export function usePrefs(): Prefs {
  const prefs = useContext(PrefsContext)
  if (!prefs) throw new Error('usePrefs must be used inside <PrefsProvider>')
  return prefs
}
