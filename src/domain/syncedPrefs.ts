// The settings kept with the account (in the login's user metadata), so they come back on a phone
// where the app was installed again, and follow the person to another device. Each is a
// localStorage entry; the newest change wins.

/** The settings that travel with the account (not this phone's backup date, tour or notices). */
export const SYNCED_PREF_KEYS = [
  'gym-tracker.lang',
  'gym-tracker.unit',
  'gym-tracker.restSeconds',
  'gym-tracker.restAuto',
  'gym-tracker.doneToTop',
  'gym-tracker.theme',
  'gym-tracker.appearance',
  'gym-tracker.cat',
  'gym-tracker.catStage',
] as const

/** When this phone's settings last changed, and which account they were last synced with. */
export const PREFS_UPDATED_KEY = 'gym-tracker.prefsUpdatedAt'
export const PREFS_ACCOUNT_KEY = 'gym-tracker.prefsAccount'

/** The settings as stored in the account: the entries set, and when they last changed. */
export interface RemotePrefs {
  values: Record<string, string>
  updatedAt: number
}

/** What this phone knows about its own settings. */
export interface LocalPrefsState {
  updatedAt?: number
  /** The account they were last synced with. */
  account?: string
}

/**
 * Whether to take the account's settings ('pull'), send this phone's ('push'), or nothing. A phone
 * that never synced with this account (installed again, or another account signing in) takes the
 * account's; otherwise the newest change wins. An account with none gets this phone's.
 */
export function prefsDirection(local: LocalPrefsState, remote: RemotePrefs | undefined, userId: string): 'pull' | 'push' | 'none' {
  if (!remote) return 'push'
  if (local.account !== userId) return 'pull'
  const mine = local.updatedAt ?? 0
  if (mine > remote.updatedAt) return 'push'
  if (remote.updatedAt > mine) return 'pull'
  return 'none'
}

/** The account's settings from user metadata, if they look right. */
export function readRemotePrefs(metadata: unknown): RemotePrefs | undefined {
  const prefs = (metadata as { prefs?: unknown } | null | undefined)?.prefs as Partial<RemotePrefs> | undefined
  if (!prefs || typeof prefs.updatedAt !== 'number' || typeof prefs.values !== 'object' || prefs.values === null) return undefined
  const values: Record<string, string> = {}
  for (const key of SYNCED_PREF_KEYS) {
    const v = (prefs.values as Record<string, unknown>)[key]
    if (typeof v === 'string') values[key] = v
  }
  return { values, updatedAt: prefs.updatedAt }
}

/** This phone's synced settings, as stored. */
export function localPrefValues(storage: Pick<Storage, 'getItem'>): Record<string, string> {
  const values: Record<string, string> = {}
  for (const key of SYNCED_PREF_KEYS) {
    const v = storage.getItem(key)
    if (v !== null) values[key] = v
  }
  return values
}

/** Event sent when a setting changes on this phone (to send it), and when the account's were applied (to reload them). */
export const PREFS_CHANGED_EVENT = 'gym-tracker:prefs-changed'
export const PREFS_PULLED_EVENT = 'gym-tracker:prefs-pulled'

/** Notes that a setting just changed here. Call after writing it. */
export function markPrefsChanged() {
  localStorage.setItem(PREFS_UPDATED_KEY, String(Date.now()))
  window.dispatchEvent(new Event(PREFS_CHANGED_EVENT))
}
