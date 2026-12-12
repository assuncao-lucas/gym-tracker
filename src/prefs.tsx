import { useEffect, useMemo, useState, type ReactNode } from 'react'
import { toDisplayWeight } from './domain/calc'
import type { WeightUnit } from './domain/types'
import { detectLanguage, exerciseName, LANGUAGES, translate, type Language } from './i18n/translate'
import { CAT_KEY, CAT_STAGE_KEY, loadCat, loadCatStage } from './cats'
import { PrefsContext, REST_OPTIONS, type Prefs } from './prefsContext'
import { APPEARANCE_KEY, applyTheme, loadAppearance, loadTheme, THEME_KEY } from './theme'

const LANG_KEY = 'gym-tracker.lang'
const UNIT_KEY = 'gym-tracker.unit'
const BACKUP_KEY = 'gym-tracker.lastBackupAt'
const REST_KEY = 'gym-tracker.restSeconds'
const REST_AUTO_KEY = 'gym-tracker.restAuto'

function loadRestSeconds(): number {
  const value = Number(localStorage.getItem(REST_KEY))
  return (REST_OPTIONS as readonly number[]).includes(value) ? value : 90
}

function loadLastBackup(): number | undefined {
  const value = Number(localStorage.getItem(BACKUP_KEY))
  return value > 0 ? value : undefined
}

function loadLanguage(): Language {
  const saved = localStorage.getItem(LANG_KEY)
  if (saved && (LANGUAGES as readonly string[]).includes(saved)) return saved as Language
  return detectLanguage(navigator.languages ?? [navigator.language])
}

function loadUnit(): WeightUnit {
  return localStorage.getItem(UNIT_KEY) === 'lb' ? 'lb' : 'kg'
}

export function PrefsProvider({ children }: { children: ReactNode }) {
  const [lang, setLangState] = useState<Language>(loadLanguage)
  const [unit, setUnitState] = useState<WeightUnit>(loadUnit)
  const [lastBackupAt, setLastBackupAt] = useState<number | undefined>(loadLastBackup)
  const [restSeconds, setRestSecondsState] = useState(loadRestSeconds)
  const [restAuto, setRestAutoState] = useState(() => localStorage.getItem(REST_AUTO_KEY) !== 'off')

  const [theme, setThemeState] = useState(loadTheme)
  const [appearance, setAppearanceState] = useState(loadAppearance)
  const [cat, setCatState] = useState(loadCat)
  const [catStage, setCatStageState] = useState(loadCatStage)

  useEffect(() => {
    document.documentElement.lang = lang
  }, [lang])

  useEffect(() => applyTheme(theme, appearance), [theme, appearance])

  const prefs = useMemo<Prefs>(() => {
    const numberFormats = new Map<number, Intl.NumberFormat>()
    const num = (value: number, maxDecimals = 2) => {
      let f = numberFormats.get(maxDecimals)
      if (!f) numberFormats.set(maxDecimals, (f = new Intl.NumberFormat(lang, { maximumFractionDigits: maxDecimals })))
      return f.format(value)
    }
    const timeFormat = new Intl.DateTimeFormat(lang, { hour: '2-digit', minute: '2-digit' })
    const dateFormat = new Intl.DateTimeFormat(lang, { weekday: 'short', day: 'numeric', month: 'short', year: 'numeric' })
    return {
      lang,
      unit,
      setLang(l) {
        localStorage.setItem(LANG_KEY, l)
        setLangState(l)
      },
      setUnit(u) {
        localStorage.setItem(UNIT_KEY, u)
        setUnitState(u)
      },
      restSeconds,
      setRestSeconds(seconds) {
        localStorage.setItem(REST_KEY, String(seconds))
        setRestSecondsState(seconds)
      },
      restAuto,
      setRestAuto(on) {
        localStorage.setItem(REST_AUTO_KEY, on ? 'on' : 'off')
        setRestAutoState(on)
      },
      theme,
      setTheme(value) {
        localStorage.setItem(THEME_KEY, value)
        setThemeState(value)
      },
      appearance,
      setAppearance(value) {
        localStorage.setItem(APPEARANCE_KEY, value)
        setAppearanceState(value)
      },
      cat,
      setCat(value) {
        localStorage.setItem(CAT_KEY, value)
        setCatState(value)
      },
      catStage,
      setCatStage(value) {
        localStorage.setItem(CAT_STAGE_KEY, value)
        setCatStageState(value)
      },
      lastBackupAt,
      markBackedUp(at) {
        localStorage.setItem(BACKUP_KEY, String(at))
        setLastBackupAt(at)
      },
      t: (key, params) => translate(lang, key, params),
      exName: (exercise) => exerciseName(lang, exercise),
      num,
      weightValue: (kg) => num(toDisplayWeight(kg, unit)),
      weight: (kg, maxDecimals) => `${num(toDisplayWeight(kg, unit), maxDecimals)}\u00a0${unit}`,
      time: (ms) => timeFormat.format(ms),
      date: (ms) => dateFormat.format(ms),
    }
  }, [lang, unit, lastBackupAt, restSeconds, restAuto, theme, appearance, cat, catStage])

  return <PrefsContext.Provider value={prefs}>{children}</PrefsContext.Provider>
}
