import { useLiveQuery } from 'dexie-react-hooks'
import { useEffect, useSyncExternalStore } from 'react'
import { useAccount } from '../accountContext'
import { repo } from '../data/instance'

/**
 * Pump without an account allows one workout (or ride, or run): after that, starting another asks
 * for an account. It counts from the first time this version ran on the phone, so whoever already
 * used it without an account gets one more too. A sign-up waiting for the owner's approval counts
 * as an account: the app keeps working on the phone meanwhile.
 */
const SINCE_KEY = 'gym-tracker.gateSince'
export const ACCOUNT_REQUESTED_KEY = 'gym-tracker.accountRequested'

function readSince(): number {
  const saved = Number(localStorage.getItem(SINCE_KEY))
  if (saved > 0) return saved
  const now = Date.now()
  localStorage.setItem(SINCE_KEY, String(now))
  return now
}

/** Read when the app loads: what was finished before it are the workouts of before the gate. */
const since = readSince()

const listeners = new Set<() => void>()
const notify = () => listeners.forEach((l) => l())
const subscribe = (l: () => void) => {
  listeners.add(l)
  return () => listeners.delete(l)
}

/** A sign-up was sent from this phone and waits for approval ('pending'), or was turned away. */
export function setAccountRequested(requested: boolean): void {
  if (requested) localStorage.setItem(ACCOUNT_REQUESTED_KEY, '1')
  else localStorage.removeItem(ACCOUNT_REQUESTED_KEY)
  notify()
}

const requestedSnapshot = () => localStorage.getItem(ACCOUNT_REQUESTED_KEY) === '1'

/** What the phone has finished, before the gate came and since. */
async function finishedCounts(): Promise<{ before: boolean; after: boolean }> {
  const done = (x: { finishedAt?: number; deletedAt?: number }) => x.finishedAt !== undefined && x.deletedAt === undefined
  // whole tables read at once and filtered here (a filter in the query walks them row by row)
  const [workouts, rides] = await Promise.all([repo.db.workouts.toArray(), repo.db.rides.toArray()])
  const all = [...workouts, ...rides].filter(done)
  return { before: all.some((x) => x.finishedAt! < since), after: all.some((x) => x.finishedAt! >= since) }
}

export interface AccountGate {
  /** Starting a workout or a ride asks for an account first. */
  locked: boolean
  /**
   * What the start screen tells someone using the app without an account: 'last' while one more
   * workout is allowed (the app was already in use before), 'locked' once it is not.
   */
  nudge: 'last' | 'locked' | null
}

export function useAccountGate(): AccountGate {
  const account = useAccount()
  const requested = useSyncExternalStore(subscribe, requestedSnapshot)
  const counts = useLiveQuery(finishedCounts, [], { before: false, after: false })
  const signedOut = account.available && account.user === null && !account.termsNeeded
  if (!signedOut || requested) return { locked: false, nudge: null }
  if (counts.after) return { locked: true, nudge: 'locked' }
  return { locked: false, nudge: counts.before ? 'last' : null }
}

// The gate as last seen by <AccountGateHost>, so any button can ask before starting.
let locked = false
let open = false
const openSnapshot = () => open

/** Keeps the gate known outside React, for guardStart(). */
export function useGateState(gate: AccountGate): void {
  useEffect(() => {
    locked = gate.locked
  }, [gate.locked])
}

/**
 * Before starting a new workout or ride: true to go on; false when an account is needed first,
 * the sheet that asks for one being opened then.
 */
export function guardStart(): boolean {
  if (!locked) return true
  open = true
  notify()
  return false
}

export function closeGateSheet(): void {
  open = false
  notify()
}

export function useGateSheetOpen(): boolean {
  return useSyncExternalStore(subscribe, openSnapshot)
}

/** guardStart() for a button that may add to the workout under way instead of starting one. */
export async function guardNewWorkout(): Promise<boolean> {
  return (await repo.activeWorkout()) !== undefined || guardStart()
}
