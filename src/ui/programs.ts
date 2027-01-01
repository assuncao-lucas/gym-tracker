import { useMemo, useSyncExternalStore } from 'react'
import { parsePrograms, withProgram, type Program } from '../domain/programs'
import { markPrefsChanged, PREFS_PULLED_EVENT, PROGRAMS_KEY } from '../domain/syncedPrefs'
import { newId } from '../data/db'

// The plans ("fichas"), kept with the account's settings as the routines' order is (see
// routineOrder.ts): they follow a change made here or on another device.

const listeners = new Set<() => void>()

function subscribe(listener: () => void): () => void {
  listeners.add(listener)
  window.addEventListener(PREFS_PULLED_EVENT, listener)
  return () => {
    listeners.delete(listener)
    window.removeEventListener(PREFS_PULLED_EVENT, listener)
  }
}

function stored(): string | null {
  try {
    return localStorage.getItem(PROGRAMS_KEY)
  } catch {
    return null
  }
}

export function readPrograms(): Program[] {
  return parsePrograms(stored())
}

/** Every plan, archived ones included, as saved. */
export function usePrograms(): Program[] {
  const raw = useSyncExternalStore(subscribe, stored)
  return useMemo(() => parsePrograms(raw), [raw])
}

function write(programs: readonly Program[]) {
  try {
    localStorage.setItem(PROGRAMS_KEY, JSON.stringify(programs))
    markPrefsChanged()
  } catch {
    // not kept
  }
  for (const listener of listeners) listener()
}

/** Saves a plan, new (no id) or changed; its routines leave any other active plan. */
export function saveProgram(program: Omit<Program, 'id'> & { id?: string }): Program {
  const saved: Program = { ...program, id: program.id ?? newId() }
  write(withProgram(readPrograms(), saved))
  return saved
}

export function archiveProgram(id: string, archived: boolean) {
  write(
    readPrograms().map((p) => {
      if (p.id !== id) return p
      const { archivedAt: _, ...rest } = p
      return archived ? { ...rest, archivedAt: Date.now() } : rest
    }),
  )
  // back in use: its routines leave the plans they went to meanwhile
  const back = readPrograms().find((p) => p.id === id)
  if (!archived && back) write(withProgram(readPrograms(), back))
}

/** Deletes a plan; its routines stay, in no plan. */
export function deleteProgram(id: string) {
  write(readPrograms().filter((p) => p.id !== id))
}
