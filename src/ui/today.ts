import { useSyncExternalStore } from 'react'
import { startOfDay } from '../domain/weekdays'

// The app may stay open in the background for days (an iPhone keeps it): the screens that show
// "today" follow the day as it turns, not the day they were drawn on.

/** With the app open, how often it looks whether the day turned. */
const CHECK_EVERY_MS = 60_000

let today = Date.now()
const listeners = new Set<() => void>()
let timer: ReturnType<typeof setInterval> | undefined

/** Moves on to the new day, if it turned since `today` (exported for the tests). */
export function checkDay(now = Date.now()): boolean {
  if (startOfDay(now) === startOfDay(today)) return false
  today = now
  for (const listener of listeners) listener()
  return true
}

const check = () => void checkDay()
const onVisible = () => document.visibilityState === 'visible' && check()

function subscribe(listener: () => void): () => void {
  if (listeners.size === 0) {
    document.addEventListener('visibilitychange', onVisible)
    window.addEventListener('focus', check)
    window.addEventListener('pageshow', check)
    timer = setInterval(check, CHECK_EVERY_MS)
  }
  listeners.add(listener)
  check()
  return () => {
    listeners.delete(listener)
    if (listeners.size > 0) return
    document.removeEventListener('visibilitychange', onVisible)
    window.removeEventListener('focus', check)
    window.removeEventListener('pageshow', check)
    clearInterval(timer)
  }
}

/** A moment of today (epoch ms): the same until the day turns, then one of the new day. */
export function useToday(): number {
  return useSyncExternalStore(subscribe, () => today)
}
