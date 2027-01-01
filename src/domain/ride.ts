// An outing measured by GPS, by bike or on foot: all of it is the same for both but the name, the
// icon and the cat (and the records, each kind's own). Plain data and arithmetic: the phone's GPS is read in rideTracker.ts.

/** A place the ride went through: latitude, longitude (degrees) and when (epoch ms). */
export type TrackPoint = readonly [lat: number, lon: number, at: number]

export const RIDE_KINDS = ['bike', 'run'] as const
export type RideKind = (typeof RIDE_KINDS)[number]
export const RIDE_ICON: Record<RideKind, string> = { bike: '🚲', run: '🏃' }

/** Synced to its owner's account once finished. */
export interface Ride {
  id: string
  /** A run; absent on a bike ride (the first ones were saved before there were runs). */
  kind?: 'run'
  startedAt: number
  finishedAt?: number
  /** Since when it is paused; absent while riding. */
  pausedAt?: number
  /** Time spent paused so far, without the current pause. */
  pausedMs: number
  distanceM: number
  /** Time actually moving: stops (a red light) are left out. */
  movingMs: number
  /** How much of the distance is straight lines over stretches without GPS. */
  gapM: number
  /** The route, in stretches: a pause starts a new one. */
  track: TrackPoint[][]
  /** Last time it was saved: where a ride cut short by a closed app stopped. */
  updatedAt: number
  /** In the trash since then. */
  deletedAt?: number
}

/** One reading of the GPS. */
export interface Fix {
  lat: number
  lon: number
  /** Metres. */
  accuracy: number
  at: number
  /** Metres per second, when the phone tells it. */
  speed?: number
}

/** Worse readings than this (metres) are not used. */
const MAX_ACCURACY_M = 30
/** Faster than this (m/s) between two readings is the GPS jumping. */
const MAX_SPEED = 30
/** Slower than this (m/s, about 3 km/h) is standing still. */
const MIN_SPEED = 0.8
/** A shorter move (metres) is GPS noise: it waits until one is clearly elsewhere. */
const MIN_STEP_M = 5
/** The same when the phone does not tell the speed: then only the distance tells noise from moving. */
const MIN_STEP_UNSURE_M = 12
/** Longer than this without a good reading is a stretch without GPS. */
export const GAP_MS = 10_000

/** Metres between two places. */
export function distanceBetween(a: Pick<Fix, 'lat' | 'lon'>, b: Pick<Fix, 'lat' | 'lon'>): number {
  const rad = Math.PI / 180
  const h =
    Math.sin(((b.lat - a.lat) * rad) / 2) ** 2 +
    Math.cos(a.lat * rad) * Math.cos(b.lat * rad) * Math.sin(((b.lon - a.lon) * rad) / 2) ** 2
  return 12_742_000 * Math.asin(Math.min(1, Math.sqrt(h)))
}

export const rideKind = (ride: Pick<Ride, 'kind'>): RideKind => ride.kind ?? 'bike'

/** The rides and the runs added up, each kind done (rides first): how many, how far and how long moving. */
export function cardioTotals(rides: readonly Pick<Ride, 'kind' | 'distanceM' | 'movingMs'>[]): { kind: RideKind; count: number; distanceM: number; movingMs: number }[] {
  return RIDE_KINDS.map((kind) => {
    const own = rides.filter((r) => rideKind(r) === kind)
    return { kind, count: own.length, distanceM: own.reduce((n, r) => n + r.distanceM, 0), movingMs: own.reduce((n, r) => n + r.movingMs, 0) }
  }).filter((k) => k.count > 0)
}

export function newRide(id: string, now: number, kind: RideKind = 'bike'): Ride {
  return { id, ...(kind === 'run' && { kind }), startedAt: now, pausedMs: 0, distanceM: 0, movingMs: 0, gapM: 0, track: [[]], updatedAt: now }
}

/** Adds GPS readings to a ride (which it changes in place, as they come every second). */
export class RideRecorder {
  readonly ride: Ride
  /** Where the distance was last counted to. */
  private anchor: Fix | undefined
  /** The last good reading, to tell jumps and stretches without GPS. */
  private last: Fix | undefined
  /** Time since the anchor whose readings had no speed: moving or still, the next step tells. */
  private unsureMs = 0

  /** Also picks up a ride the app was closed on: it goes on from the route's last place. */
  constructor(ride: Ride) {
    this.ride = ride
    const end = ride.track.at(-1)?.at(-1)
    if (end && ride.pausedAt === undefined) this.anchor = this.last = { lat: end[0], lon: end[1], at: end[2], accuracy: 0 }
  }

  /** Whether the reading was good enough to use. */
  add(fix: Fix): boolean {
    const { ride, last } = this
    if (ride.pausedAt !== undefined || ride.finishedAt !== undefined) return false
    // a place the phone kept from before the start, or readings out of order
    if (fix.at < ride.startedAt || (last && fix.at <= last.at) || fix.accuracy > MAX_ACCURACY_M) return false
    let gap = false
    if (last) {
      const ms = fix.at - last.at
      const metres = distanceBetween(last, fix)
      const speed = (metres / ms) * 1000
      if (speed > MAX_SPEED) return false
      gap = ms > GAP_MS
      if (gap) ride.movingMs += speed >= MIN_SPEED ? ms : 0
      else if (fix.speed === undefined) this.unsureMs += ms
      else if (fix.speed >= MIN_SPEED) ride.movingMs += ms
      if (gap && metres > MIN_STEP_M) ride.gapM += metres
    }
    this.last = fix
    const step = this.anchor ? distanceBetween(this.anchor, fix) : 0
    // Standing still, the GPS wanders, sometimes by tens of metres: nothing counts until the phone
    // says it moves again (then from where it stopped).
    const still = !gap && fix.speed !== undefined && fix.speed < MIN_SPEED
    const least = fix.speed === undefined && !gap ? Math.max(MIN_STEP_UNSURE_M, fix.accuracy) : Math.max(MIN_STEP_M, fix.accuracy / 2)
    if (!this.anchor || (!still && step > least)) {
      if (this.anchor && (step / (fix.at - this.anchor.at)) * 1000 >= MIN_SPEED) ride.movingMs += this.unsureMs
      this.unsureMs = 0
      ride.distanceM += step
      this.anchor = fix
      ride.track.at(-1)!.push([fix.lat, fix.lon, fix.at])
    }
    return true
  }

  pause(now: number): void {
    if (this.ride.pausedAt === undefined) this.ride.pausedAt = now
  }

  /** What is moved while paused does not count. */
  resume(now: number): void {
    const { ride } = this
    if (ride.pausedAt === undefined) return
    ride.pausedMs += Math.max(0, now - ride.pausedAt)
    delete ride.pausedAt
    this.anchor = this.last = undefined
    this.unsureMs = 0
    if (ride.track.at(-1)!.length > 0) ride.track.push([])
  }

  /** Finished while paused, it ended when it was paused. */
  finish(now: number): void {
    const { ride } = this
    ride.finishedAt = ride.pausedAt ?? now
    delete ride.pausedAt
    ride.track = ride.track.filter((stretch) => stretch.length > 0)
  }
}

/** Time since the start, without the pauses. */
export function rideElapsedMs(ride: Ride, now: number): number {
  return Math.max(0, (ride.finishedAt ?? ride.pausedAt ?? now) - ride.startedAt - ride.pausedMs)
}

/** Average speed while moving, in km/h (0 before there is one). */
export function rideAverageKmh(ride: Pick<Ride, 'distanceM' | 'movingMs'>): number {
  return ride.movingMs > 0 ? (ride.distanceM / ride.movingMs) * 3600 : 0
}

/** Too much of it without GPS for the distance to be told as exact. */
export function rideApproximate(ride: Pick<Ride, 'distanceM' | 'gapM'>): boolean {
  return ride.gapM > 100 && ride.gapM > ride.distanceM * 0.02
}

/** Whether a ride is longer than every earlier one of its kind (the first one has nothing to beat). */
export function isLongestRide(ride: Ride, rides: readonly Ride[]): boolean {
  const earlier = rides.filter((r) => r.id !== ride.id && r.kind === ride.kind && r.startedAt < ride.startedAt)
  return earlier.length > 0 && earlier.every((r) => r.distanceM < ride.distanceM)
}

/** The route as SVG paths in a width × height box (north up), or undefined when there is none to draw. */
export function routeDrawing(track: readonly TrackPoint[][], width: number, height: number, margin: number) {
  const points = track.flat()
  if (points.length < 2) return undefined
  const range = (of: (p: TrackPoint) => number) => {
    let [min, max] = [Infinity, -Infinity]
    for (const p of points) {
      min = Math.min(min, of(p))
      max = Math.max(max, of(p))
    }
    return [min, max]
  }
  const [south, north] = range((p) => p[0])
  // a degree of longitude is shorter away from the equator
  const squeeze = Math.cos((((south + north) / 2) * Math.PI) / 180)
  const [west, east] = range((p) => p[1] * squeeze)
  const scale = Math.min((width - 2 * margin) / Math.max(east - west, 1e-9), (height - 2 * margin) / Math.max(north - south, 1e-9))
  const place = (p: TrackPoint) => ({
    x: width / 2 + (p[1] * squeeze - (west + east) / 2) * scale,
    y: height / 2 - (p[0] - (south + north) / 2) * scale,
  })
  const path = track
    .filter((stretch) => stretch.length > 1)
    .map((stretch) =>
      stretch
        .map((p, i) => {
          const { x, y } = place(p)
          return `${i === 0 ? 'M' : 'L'}${x.toFixed(1)} ${y.toFixed(1)}`
        })
        .join(''),
    )
    .join('')
  return { path, start: place(points[0]), end: place(points[points.length - 1]) }
}
