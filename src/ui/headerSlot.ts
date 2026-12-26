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

// The title bar's height, measured, as the CSS variable --header-h: what scrolls to a place on the
// page keeps it clear of the sticky bar by its real size, never by a guessed one.
let observed: HTMLElement | null = null
const resize =
  typeof ResizeObserver === 'undefined'
    ? null
    : new ResizeObserver(([entry]) => {
        const height = (entry.target as HTMLElement).offsetHeight
        document.documentElement.style.setProperty('--header-h', `${height}px`)
      })

/** The header's ref, for its height. */
export function measureHeader(el: HTMLElement | null) {
  if (el === observed) return
  if (observed) resize?.unobserve(observed)
  observed = el
  if (el) resize?.observe(el)
}

/** Where the sticky title bar ends on the screen (0 without one). */
export function headerBottom(): number {
  return document.querySelector('.app-header')?.getBoundingClientRect().bottom ?? 0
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
