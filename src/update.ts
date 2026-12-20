import { useSyncExternalStore } from 'react'
import type { TabId } from './nav'

/**
 * App updates. A new version is downloaded in the background and waits; nothing reloads the app
 * by itself, so a workout in progress is never interrupted. The update is offered only on calm
 * screens (the start screen and Settings, see UpdateNotice) or applied from Settings → "Check for
 * updates". main.tsx connects the service worker here, so the rest of the app (and the tests)
 * never import it.
 */

/** How often the app looks for a new version while it stays open, and the least time between checks. */
const CHECK_EVERY_MS = 30 * 60_000
const MIN_GAP_MS = 60_000
/** How long a manual check waits for a found version to download. */
const DOWNLOAD_WAIT_MS = 30_000

let ready = false
let registration: ServiceWorkerRegistration | undefined
let activate: (() => Promise<void>) | undefined
let lastCheck = 0
const listeners = new Set<() => void>()

function setReady() {
  if (ready) return
  ready = true
  for (const l of listeners) l()
}

/** Called by main.tsx with the service worker's registration and the function that activates a waiting version. */
export function connectUpdates(r: ServiceWorkerRegistration, activateWaiting: () => Promise<void>) {
  registration = r
  activate = activateWaiting
  if (r.waiting) setReady()
  const quietCheck = () => {
    if (Date.now() - lastCheck < MIN_GAP_MS || !navigator.onLine) return
    lastCheck = Date.now()
    r.update().catch(() => {})
  }
  // An iPhone app comes back from the background rather than reopening: look again then.
  document.addEventListener('visibilitychange', () => document.visibilityState === 'visible' && quietCheck())
  setInterval(quietCheck, CHECK_EVERY_MS)
}

/** The service worker found a new version and it is waiting. */
export const markUpdateReady = setReady

/** Whether a new version is downloaded and waiting. */
export function useUpdateReady(): boolean {
  return useSyncExternalStore(
    (l) => {
      listeners.add(l)
      return () => listeners.delete(l)
    },
    () => ready,
  )
}

export type CheckResult = 'ready' | 'latest' | 'offline'

/**
 * Looks for a new version now and waits for it to download. Without a service worker (a browser
 * without one, or a page not served over HTTPS, like the LAN preview) every load is already the
 * latest version, so the answer is 'ready' and applyUpdate reloads.
 */
export async function checkForUpdate(): Promise<CheckResult> {
  if (ready) return 'ready'
  if (!navigator.onLine) return 'offline'
  registration ??= await navigator.serviceWorker?.getRegistration().catch(() => undefined)
  if (!registration) return 'ready'
  lastCheck = Date.now()
  try {
    await registration.update()
  } catch {
    return 'offline'
  }
  const installing = registration.installing
  if (installing) {
    await new Promise<void>((resolve) => {
      const done = () => installing.state !== 'installing' && resolve()
      installing.addEventListener('statechange', done)
      setTimeout(resolve, DOWNLOAD_WAIT_MS)
      done()
    })
  }
  if (registration.waiting) setReady()
  return ready ? 'ready' : 'latest'
}

/** Remembers, across the reload, the version updated from and the tab to come back to. */
const UPDATING_KEY = 'gym-tracker.updating'

export interface UpdateResult {
  /** The version before the reload; the same as now when there was nothing new. */
  from: string
  tab: TabId
}

let result: UpdateResult | null | undefined

/** The update that reloaded the app, read once at start (the same answer on every call). */
export function takeUpdateResult(): UpdateResult | null {
  if (result === undefined) {
    try {
      result = JSON.parse(sessionStorage.getItem(UPDATING_KEY) ?? 'null') as UpdateResult | null
    } catch {
      result = null
    }
    sessionStorage.removeItem(UPDATING_KEY)
  }
  return result
}

/** Switches to the waiting version and reloads the app, coming back to `tab` with a word on what happened. */
export function applyUpdate(tab: TabId) {
  sessionStorage.setItem(UPDATING_KEY, JSON.stringify({ from: __APP_VERSION__, tab } satisfies UpdateResult))
  // A page the service worker does not control yet (the first visit) gets the new version by reloading.
  if (activate && registration?.waiting && navigator.serviceWorker?.controller) {
    void activate()
    // in case the switch never reports back
    setTimeout(() => location.reload(), 5000)
  } else location.reload()
}

/** Reloads the app after an error, on the waiting version when there is one (it may be the fix). */
export function reloadApp() {
  if (activate && registration?.waiting && navigator.serviceWorker?.controller) {
    void activate()
    setTimeout(() => location.reload(), 5000)
  } else location.reload()
}
