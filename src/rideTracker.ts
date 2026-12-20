import { useSyncExternalStore } from 'react'
import { newId } from './data/db'
import { repo } from './data/instance'
import { newRide, RideRecorder, type Ride, type RideKind } from './domain/ride'

/**
 * The ride (or run) in progress, outside React so it goes on recording in any tab. The GPS only works
 * while the app is open with the screen on (tested on the iPhone, 2026-12-19: not a single reading
 * while locked or in another app), so the screen is kept on. The ride is saved as it goes: closed
 * by the phone, the app picks it up on opening.
 */

/** How often the ride is saved while it goes. */
const SAVE_EVERY_MS = 5000
/** A ride left for longer than this (the app was closed) comes back paused where it stopped. */
const ABANDONED_MS = 30 * 60_000
/** Back on screen, how long to wait for the GPS before asking for it again. */
const REVIVE_MS = 15_000
const LOCKED_KEY = 'gym-tracker.rideLocked'

export interface RideState {
  ride: Ride
  /** When the GPS last gave a good reading. */
  lastFixAt?: number
  /** Current speed (m/s), when known. */
  speed?: number
  /** The phone does not let the app use the location. */
  denied: boolean
  /** The screen ignores touches (in the basket, a pocket) until unlocked. */
  locked: boolean
  /** To be locked shortly: once the GPS works, after a countdown (RideScreen). */
  locking: boolean
}

let state: RideState | null = null
let recorder: RideRecorder | undefined
let watch: number | undefined
let savedAt = 0
let wakeLock: WakeLockSentinel | undefined
const listeners = new Set<() => void>()

function emit(change: Partial<Omit<RideState, 'ride'>> = {}) {
  // a copy: the recorder changes the ride in place
  state = recorder ? { denied: false, locked: false, locking: false, ...state, ...change, ride: { ...recorder.ride } } : null
  listeners.forEach((l) => l())
}

async function save() {
  if (!recorder) return
  savedAt = recorder.ride.updatedAt = Date.now()
  await repo.db.rides.put(recorder.ride)
}

function stopGps() {
  if (watch !== undefined) navigator.geolocation.clearWatch(watch)
  watch = undefined
}

function startGps() {
  stopGps()
  if (!('geolocation' in navigator)) return emit({ denied: true })
  watch = navigator.geolocation.watchPosition(
    ({ coords, timestamp }) => {
      if (!recorder) return
      const speed = coords.speed !== null && coords.speed >= 0 ? coords.speed : undefined
      const good = recorder.add({ lat: coords.latitude, lon: coords.longitude, accuracy: coords.accuracy, at: timestamp, speed })
      emit(good ? { denied: false, lastFixAt: Date.now(), speed } : { denied: false })
      if (Date.now() - savedAt > SAVE_EVERY_MS) void save()
    },
    (error) => {
      if (error.code === error.PERMISSION_DENIED) emit({ denied: true })
    },
    { enableHighAccuracy: true, maximumAge: 0 },
  )
}

/** The screen stays on while riding; the phone drops this whenever the app is hidden. */
async function keepScreenOn() {
  const wanted = () => recorder !== undefined && recorder.ride.pausedAt === undefined && document.visibilityState === 'visible'
  if (!wanted() || wakeLock || !('wakeLock' in navigator)) return
  try {
    const lock = await navigator.wakeLock.request('screen')
    if (!wanted() || wakeLock) return void lock.release()
    wakeLock = lock
    lock.addEventListener('release', () => {
      if (wakeLock === lock) wakeLock = undefined
    })
  } catch {
    // refused (low battery): the ride still records while the screen is on
  }
}

function letScreenOff() {
  void wakeLock?.release()
  wakeLock = undefined
}

function onVisibility() {
  if (!recorder || recorder.ride.pausedAt !== undefined) return
  if (document.visibilityState === 'hidden') return void save()
  void keepScreenOn()
  const back = Date.now()
  setTimeout(() => {
    if (recorder && recorder.ride.pausedAt === undefined && (state?.lastFixAt ?? 0) < back) startGps()
  }, REVIVE_MS)
}

function open(ride: Ride, locked: boolean) {
  recorder = new RideRecorder(ride)
  document.addEventListener('visibilitychange', onVisibility)
  if (ride.pausedAt === undefined) {
    startGps()
    void keepScreenOn()
  }
  setLocked(locked)
}

function close() {
  document.removeEventListener('visibilitychange', onVisibility)
  stopGps()
  letScreenOff()
  localStorage.removeItem(LOCKED_KEY)
  recorder = undefined
  emit()
}

export function setLocked(locked: boolean) {
  if (locked) localStorage.setItem(LOCKED_KEY, '1')
  else localStorage.removeItem(LOCKED_KEY)
  emit({ locked, locking: false })
}

/** Starts a ride, to be locked shortly with `protect`; from a tap, so the phone may ask for the location. */
export async function startRide(kind: RideKind, protect: boolean): Promise<void> {
  if (recorder) return
  open(newRide(newId(), Date.now(), kind), false)
  if (protect) emit({ locking: true })
  await save()
}

export async function pauseRide(): Promise<void> {
  recorder?.pause(Date.now())
  stopGps()
  letScreenOff()
  emit({ speed: undefined })
  await save()
}

export async function resumeRide(): Promise<void> {
  recorder?.resume(Date.now())
  startGps()
  void keepScreenOn()
  emit({ lastFixAt: undefined })
  await save()
}

/** Asks for the location again, after it was not allowed. */
export const retryGps = startGps

/** Ends the ride and returns its id. */
export async function finishRide(): Promise<string | undefined> {
  if (!recorder) return undefined
  recorder.finish(Date.now())
  const { id } = recorder.ride
  await save()
  close()
  return id
}

export async function discardRide(): Promise<void> {
  const id = recorder?.ride.id
  close()
  if (id) await repo.db.rides.delete(id)
}

let restored = false

/** On opening the app: a ride it was closed on goes on, or comes back paused if that was long ago. */
export async function restoreRide(): Promise<boolean> {
  if (restored) return false
  restored = true
  const ride = (await repo.db.rides.toArray()).find((r) => r.finishedAt === undefined)
  if (!ride || recorder) return false
  if (ride.pausedAt === undefined && Date.now() - ride.updatedAt > ABANDONED_MS) ride.pausedAt = ride.updatedAt
  open(ride, ride.pausedAt === undefined && localStorage.getItem(LOCKED_KEY) === '1')
  return true
}

/** The ride in progress, live; null when there is none. */
export function useRide(): RideState | null {
  return useSyncExternalStore(
    (listener) => {
      listeners.add(listener)
      return () => listeners.delete(listener)
    },
    () => state,
  )
}
