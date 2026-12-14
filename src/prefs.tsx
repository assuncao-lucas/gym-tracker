import { useEffect, useMemo, useState, type ReactNode } from 'react'
import { toDisplayWeight } from './domain/calc'
import type { WeightUnit } from './domain/types'
import { detectLanguage, exerciseName, LANGUAGES, translate, type Language } from './i18n/translate'
import { CAT_KEY, CAT_STAGE_KEY, loadCat, loadCatStage } from './cats'
import { PrefsContext, REST_OPTIONS, type Prefs } from './prefsContext'
import { APPEARANCE_KEY, applyTheme, loadAppearance, loadTheme, THEME_KEY } from './theme'
import { markPrefsChanged, PREFS_PULLED_EVENT } from './domain/syncedPrefs'

const LANG_KEY = 'gym-tracker.lang'
const UNIT_KEY = 'gym-tracker.unit'
const BACKUP_KEY = 'gym-tracker.lastBackupAt'
const REST_KEY = 'gym-tracker.restSeconds'
const REST_AUTO_KEY = 'gym-tracker.restAuto'
const DONE_TO_TOP_KEY = 'gym-tracker.doneToTop'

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
  const [doneToTop, setDoneToTopState] = useState(() => localStorage.getItem(DONE_TO_TOP_KEY) !== 'off')

  const [theme, setThemeState] = useState(loadTheme)
  const [appearance, setAppearanceState] = useState(loadAppearance)
  const [cat, setCatState] = useState(loadCat)
  const [catStage, setCatStageState] = useState(loadCatStage)

  // the account's settings were applied to this phone (see PrefsSync): read them again
  useEffect(() => {
    const reload = () => {
      setLangState(loadLanguage())
      setUnitState(loadUnit())
      setRestSecondsState(loadRestSeconds())
      setRestAutoState(localStorage.getItem(REST_AUTO_KEY) !== 'off')
      setDoneToTopState(localStorage.getItem(DONE_TO_TOP_KEY) !== 'off')
      setThemeState(loadTheme())
      setAppearanceState(loadAppearance())
      setCatState(loadCat())
      setCatStageState(loadCatStage())
    }
    window.addEventListener(PREFS_PULLED_EVENT, reload)
    return () => window.removeEventListener(PREFS_PULLED_EVENT, reload)
  }, [])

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
        markPrefsChanged()
      },
      setUnit(u) {
        localStorage.setItem(UNIT_KEY, u)
        setUnitState(u)
        markPrefsChanged()
      },
      restSeconds,
      setRestSeconds(seconds) {
        localStorage.setItem(REST_KEY, String(seconds))
        setRestSecondsState(seconds)
        markPrefsChanged()
      },
      restAuto,
      setRestAuto(on) {
        localStorage.setItem(REST_AUTO_KEY, on ? 'on' : 'off')
        setRestAutoState(on)
        markPrefsChanged()
      },
      doneToTop,
      setDoneToTop(on) {
        localStorage.setItem(DONE_TO_TOP_KEY, on ? 'on' : 'off')
        setDoneToTopState(on)
        markPrefsChanged()
      },
      theme,
      setTheme(value) {
        localStorage.setItem(THEME_KEY, value)
        setThemeState(value)
        markPrefsChanged()
      },
      appearance,
      setAppearance(value) {
        localStorage.setItem(APPEARANCE_KEY, value)
        setAppearanceState(value)
        markPrefsChanged()
      },
      cat,
      setCat(value) {
        localStorage.setItem(CAT_KEY, value)
        setCatState(value)
        markPrefsChanged()
      },
      catStage,
      setCatStage(value) {
        localStorage.setItem(CAT_STAGE_KEY, value)
        setCatStageState(value)
        markPrefsChanged()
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
  }, [lang, unit, lastBackupAt, restSeconds, restAuto, doneToTop, theme, appearance, cat, catStage])

  return <PrefsContext.Provider value={prefs}>{children}</PrefsContext.Provider>
}
