import { useSyncExternalStore } from 'react'
import { weekStartFor } from '../domain/weekdays'
import { usePrefs } from '../prefsContext'

/** Where this phone keeps the first day of the week, chosen in the week plan: '1' Sunday, '0' Monday. */
const SUNDAY_KEY = 'gym-tracker.weekFromSunday'

const listeners = new Set<() => void>()

function subscribe(listener: () => void): () => void {
  listeners.add(listener)
  return () => listeners.delete(listener)
}

function stored(): string | null {
  try {
    return localStorage.getItem(SUNDAY_KEY)
  } catch {
    return null
  }
}

/**
 * The first day of the training week (0 = Sunday, 1 = Monday), in the week plan and the week's
 * summary: the one chosen, else the language's. History's calendar keeps to the language's.
 */
export function useWeekStart(): 0 | 1 {
  const { lang } = usePrefs()
  const value = useSyncExternalStore(subscribe, stored)
  return value === '0' ? 1 : value === '1' ? 0 : weekStartFor(lang)
}

export function saveWeekStart(start: 0 | 1) {
  try {
    localStorage.setItem(SUNDAY_KEY, start === 0 ? '1' : '0')
  } catch {
    // not kept
  }
  for (const listener of listeners) listener()
}
