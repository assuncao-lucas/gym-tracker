import { useMemo, useSyncExternalStore } from 'react'
import { markPrefsChanged, PREFS_PULLED_EVENT, ROUTINE_ORDER_KEY } from '../domain/syncedPrefs'

// The order of the routines in the Workout tab, as dragged: their ids, kept with the account's
// settings. A routine not in it (new, or from before) goes after the ones that are, by name.

const listeners = new Set<() => void>()

function subscribe(listener: () => void): () => void {
  listeners.add(listener)
  // the account's settings, taken on this phone
  window.addEventListener(PREFS_PULLED_EVENT, listener)
  return () => {
    listeners.delete(listener)
    window.removeEventListener(PREFS_PULLED_EVENT, listener)
  }
}

function stored(): string | null {
  try {
    return localStorage.getItem(ROUTINE_ORDER_KEY)
  } catch {
    return null
  }
}

function parse(raw: string | null): string[] {
  try {
    const ids: unknown = JSON.parse(raw ?? '[]')
    return Array.isArray(ids) ? ids.filter((id): id is string => typeof id === 'string') : []
  } catch {
    return []
  }
}

/** The routines in the order chosen (`routines` come sorted by name). */
export function orderRoutines<T extends { id: string }>(routines: readonly T[], order: readonly string[]): T[] {
  const place = new Map(order.map((id, i) => [id, i]))
  const placed = routines.filter((r) => place.has(r.id)).sort((a, b) => place.get(a.id)! - place.get(b.id)!)
  return [...placed, ...routines.filter((r) => !place.has(r.id))]
}

/** The routines, in the order chosen; it follows a change made here or on another device. */
export function useRoutineOrder<T extends { id: string }>(routines: readonly T[]): T[] {
  const raw = useSyncExternalStore(subscribe, stored)
  return useMemo(() => orderRoutines(routines, parse(raw)), [routines, raw])
}

/** Keeps a new order (every routine's id, in order). */
export function saveRoutineOrder(ids: readonly string[]) {
  try {
    localStorage.setItem(ROUTINE_ORDER_KEY, JSON.stringify(ids))
    markPrefsChanged()
  } catch {
    // not kept
  }
  for (const listener of listeners) listener()
}
