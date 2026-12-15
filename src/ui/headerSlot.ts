import { useSyncExternalStore } from 'react'

// A place in the title bar (App's header) where a screen may put an action, level with the title.
let slot: HTMLElement | null = null
const listeners = new Set<() => void>()

/** The header's ref: the element is there (or gone). */
export function setHeaderSlot(el: HTMLElement | null) {
  if (el === slot) return
  slot = el
  listeners.forEach((l) => l())
}

/** The header's slot, for a portal (null until the header is on screen). */
export function useHeaderSlot(): HTMLElement | null {
  return useSyncExternalStore(
    (listener) => {
      listeners.add(listener)
      return () => listeners.delete(listener)
    },
    () => slot,
  )
}
