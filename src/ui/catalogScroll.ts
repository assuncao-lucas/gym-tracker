/**
 * A request, from another tab, to show the Workout tab at its routines rather than at its top:
 * taken by the catalogue when it appears, within a moment (an old request is dropped).
 */
let requestedAt = 0

export function showRoutinesNext() {
  requestedAt = Date.now()
}

export function takeRoutinesRequest(): boolean {
  const fresh = Date.now() - requestedAt < 2000
  requestedAt = 0
  return fresh
}
