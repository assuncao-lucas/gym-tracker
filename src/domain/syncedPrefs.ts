// The settings kept with the account (in the login's user metadata), so they come back on a phone
// where the app was installed again, and follow the person to another device. Each is a
// localStorage entry; the newest change wins.

/** The days cardio is planned for (see ui/cardioPlan.ts). */
export const CARDIO_PLAN_KEY = 'gym-tracker.cardioPlan'

/** The routines' order in the Workout tab, as dragged (see ui/routineOrder.ts). */
export const ROUTINE_ORDER_KEY = 'gym-tracker.routineOrder'

/** The plans ("fichas") that group routines (see domain/programs.ts). */
export const PROGRAMS_KEY = 'gym-tracker.programs'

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
  CARDIO_PLAN_KEY,
  // the first day of the week, chosen in the week plan (see ui/weekStart.ts)
  'gym-tracker.weekFromSunday',
  ROUTINE_ORDER_KEY,
  PROGRAMS_KEY,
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
  /** The settings themselves, as stored. */
  values?: Record<string, string>
}

/**
 * Whether to take the account's settings ('pull'), send this phone's ('push'), or nothing. A phone
 * that never synced with this account (installed again, or another account signing in) takes the
 * account's; otherwise the newest change wins. An account with none gets this phone's. With no
 * newer change on either side, a setting the account has and this phone lost is taken back.
 */
export function prefsDirection(local: LocalPrefsState, remote: RemotePrefs | undefined, userId: string): 'pull' | 'push' | 'none' {
  if (!remote) return 'push'
  if (local.account !== userId) return 'pull'
  const mine = local.updatedAt ?? 0
  if (mine > remote.updatedAt) return 'push'
  if (remote.updatedAt > mine) return 'pull'
  const { values } = local
  return values && Object.keys(remote.values).some((k) => !(k in values)) ? 'pull' : 'none'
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

/** What this phone knows about its settings, from its storage. */
export function localPrefsState(storage: Pick<Storage, 'getItem'>): LocalPrefsState {
  return {
    updatedAt: Number(storage.getItem(PREFS_UPDATED_KEY)) || undefined,
    account: storage.getItem(PREFS_ACCOUNT_KEY) ?? undefined,
    values: localPrefValues(storage),
  }
}

/** Puts the account's settings on this phone. */
export function storeRemotePrefs(storage: Pick<Storage, 'setItem' | 'removeItem'>, remote: RemotePrefs, userId: string) {
  for (const key of SYNCED_PREF_KEYS) {
    if (key in remote.values) storage.setItem(key, remote.values[key])
    else storage.removeItem(key)
  }
  storage.setItem(PREFS_UPDATED_KEY, String(remote.updatedAt))
  storage.setItem(PREFS_ACCOUNT_KEY, userId)
}

/**
 * Before the first screen: takes the account's settings from the sign-in saved on this phone (it
 * carries a copy of them), when they are newer than the phone's or the phone's were lost. Needs no
 * network, so the app never opens in the default colours while it waits for the server.
 */
export function restorePrefsFromSession(storage: Pick<Storage, 'getItem' | 'setItem' | 'removeItem'>, sessionKey: string) {
  try {
    const user = JSON.parse(storage.getItem(sessionKey) ?? 'null')?.user
    const remote = readRemotePrefs(user?.user_metadata)
    if (typeof user?.id !== 'string' || !remote) return
    if (prefsDirection(localPrefsState(storage), remote, user.id) === 'pull') storeRemotePrefs(storage, remote, user.id)
  } catch {
    // unreadable: the settings come from the server, as usual
  }
}

/** Event sent when a setting changes on this phone (to send it), and when the account's were applied (to reload them). */
export const PREFS_CHANGED_EVENT = 'gym-tracker:prefs-changed'
export const PREFS_PULLED_EVENT = 'gym-tracker:prefs-pulled'

/** Notes that a setting just changed here. Call after writing it. */
export function markPrefsChanged() {
  localStorage.setItem(PREFS_UPDATED_KEY, String(Date.now()))
  window.dispatchEvent(new Event(PREFS_CHANGED_EVENT))
}

/** The week plan's part of the settings (the cardio days, the first day of the week) and the routines' order. */
export const PLAN_PREF_KEYS = [CARDIO_PLAN_KEY, 'gym-tracker.weekFromSunday', ROUTINE_ORDER_KEY] as const

/**
 * Signing out and removing this phone's data: the week plan goes with the routines, though it is
 * kept among the settings. Only here: the account keeps its own, and as this phone no longer
 * belongs to it, the next sign-in takes the account's settings whole.
 */
export function clearPlanPrefs(storage: Pick<Storage, 'removeItem'> = localStorage) {
  for (const key of PLAN_PREF_KEYS) storage.removeItem(key)
  storage.removeItem(PREFS_ACCOUNT_KEY)
  window.dispatchEvent(new Event(PREFS_PULLED_EVENT))
}
