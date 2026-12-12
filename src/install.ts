import { useSyncExternalStore } from 'react'

/** True when the app runs from its home-screen icon rather than in a browser tab. */
export function isInstalled(): boolean {
  return (
    window.matchMedia('(display-mode: standalone)').matches ||
    (navigator as Navigator & { standalone?: boolean }).standalone === true
  )
}

export type Platform = 'ios' | 'android' | 'other'
export type Browser = 'safari' | 'chrome' | 'firefox' | 'edge' | 'samsung' | 'other'

/** The phone's system and browser, from the user agent; only used to open the right instructions. */
export function detectDevice(ua = navigator.userAgent, touchPoints = navigator.maxTouchPoints ?? 0): { platform: Platform; browser: Browser } {
  // iPadOS reports itself as a Mac; a touch screen gives it away.
  if (/iPhone|iPad|iPod/.test(ua) || (/Macintosh/.test(ua) && touchPoints > 1)) {
    const browser: Browser = /CriOS/.test(ua) ? 'chrome' : /FxiOS/.test(ua) ? 'firefox' : /EdgiOS/.test(ua) ? 'edge' : /Safari/.test(ua) ? 'safari' : 'other'
    return { platform: 'ios', browser }
  }
  if (/Android/.test(ua)) {
    const browser: Browser = /SamsungBrowser/.test(ua)
      ? 'samsung'
      : /Firefox/.test(ua)
        ? 'firefox'
        : /EdgA/.test(ua)
          ? 'edge'
          : /Chrome/.test(ua)
            ? 'chrome'
            : 'other'
    return { platform: 'android', browser }
  }
  return { platform: 'other', browser: 'other' }
}

// Chrome (and other Chromium browsers) offer their own install dialog through this event. It fires
// early, so it is caught as soon as this module loads (main.tsx imports it).
interface InstallPromptEvent extends Event {
  prompt(): Promise<void>
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed' }>
}

let promptEvent: InstallPromptEvent | null = null
const listeners = new Set<() => void>()
const notify = () => listeners.forEach((l) => l())

if (typeof window !== 'undefined') {
  window.addEventListener('beforeinstallprompt', (e) => {
    e.preventDefault()
    promptEvent = e as InstallPromptEvent
    notify()
  })
  window.addEventListener('appinstalled', () => {
    promptEvent = null
    notify()
  })
}

/** Whether the browser's own install dialog can be opened (Chrome on Android, mostly). */
export function useCanPromptInstall(): boolean {
  return useSyncExternalStore(
    (l) => {
      listeners.add(l)
      return () => listeners.delete(l)
    },
    () => promptEvent !== null,
  )
}

/** Opens the browser's install dialog; the event can only be used once. */
export async function promptInstall(): Promise<boolean> {
  const event = promptEvent
  if (!event) return false
  promptEvent = null
  notify()
  await event.prompt()
  return (await event.userChoice).outcome === 'accepted'
}

const NOTICE_HIDDEN_KEY = 'gym-tracker.installNoticeHidden'

export function installNoticeHidden(): boolean {
  return localStorage.getItem(NOTICE_HIDDEN_KEY) === '1'
}

export function hideInstallNotice(): void {
  localStorage.setItem(NOTICE_HIDDEN_KEY, '1')
}
