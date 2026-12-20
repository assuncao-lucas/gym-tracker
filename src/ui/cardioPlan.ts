import { useMemo, useSyncExternalStore } from 'react'
import { CARDIO_PLAN_KEY, markPrefsChanged, PREFS_CHANGED_EVENT, PREFS_PULLED_EVENT } from '../domain/syncedPrefs'
import { parseDayPlan, type DayPlan } from '../domain/weekdays'

function subscribe(listener: () => void): () => void {
  window.addEventListener(PREFS_CHANGED_EVENT, listener)
  window.addEventListener(PREFS_PULLED_EVENT, listener)
  return () => {
    window.removeEventListener(PREFS_CHANGED_EVENT, listener)
    window.removeEventListener(PREFS_PULLED_EVENT, listener)
  }
}

/**
 * The days cardio is planned for (a ride or a run, whichever). It is no routine, so it is kept as a
 * setting, which travels with the account.
 */
export function useCardioPlan(): DayPlan | undefined {
  const text = useSyncExternalStore(subscribe, () => localStorage.getItem(CARDIO_PLAN_KEY))
  return useMemo(() => parseDayPlan(text), [text])
}

export function saveCardioPlan(days: readonly number[], until: number | undefined) {
  const next = days.length ? JSON.stringify({ weekdays: days, planUntil: until }) : null
  if (next === localStorage.getItem(CARDIO_PLAN_KEY)) return
  if (next === null) localStorage.removeItem(CARDIO_PLAN_KEY)
  else localStorage.setItem(CARDIO_PLAN_KEY, next)
  markPrefsChanged()
}
