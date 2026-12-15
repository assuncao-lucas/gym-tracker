import { useSyncExternalStore } from 'react'

// Whether the workout's how-to card is open: the cat panel stays folded meanwhile, so the card
// (and the sets under it) have the room.
let open = false
const listeners = new Set<() => void>()

/** The workout screen says when its how-to card opens or closes (or the screen goes away). */
export function setWorkoutHelpOpen(value: boolean) {
  if (value === open) return
  open = value
  listeners.forEach((l) => l())
}

/** The how-to card is open on the workout screen. */
export function useWorkoutHelpOpen(): boolean {
  return useSyncExternalStore(
    (listener) => {
      listeners.add(listener)
      return () => listeners.delete(listener)
    },
    () => open,
  )
}
