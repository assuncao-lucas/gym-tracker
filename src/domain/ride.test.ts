import { describe, expect, it } from 'vitest'
import { cardioTotals, isLongestRide, newRide, rideApproximate, rideAverageKmh, rideElapsedMs, RideRecorder, routeDrawing, type Fix } from './ride'

const START = 1_000_000
/** A reading `north` metres up from the start, `s` seconds in. */
const fix = (s: number, north: number, extra: Partial<Fix> = {}): Fix => ({ lat: north / 111_194.93, lon: 0, accuracy: 5, at: START + s * 1000, ...extra })
const recorder = () => new RideRecorder(newRide('r', START))
/** Rides from second `from` to `to` at 5 m/s, starting `north` metres up. */
const go = (r: RideRecorder, from: number, to: number, north: number) => {
  for (let s = from; s <= to; s++) r.add(fix(s, north + (s - from) * 5, { speed: 5 }))
}

describe('RideRecorder', () => {
  it('measures distance, moving time and average speed', () => {
    const r = recorder()
    go(r, 0, 200, 0)
    expect(r.ride.distanceM).toBeCloseTo(1000, -1)
    expect(r.ride.movingMs).toBe(200_000)
    expect(rideAverageKmh(r.ride)).toBeCloseTo(18, 0)
  })

  it('standing still adds no distance nor moving time, in spite of GPS noise', () => {
    const r = recorder()
    go(r, 0, 100, 0)
    const { distanceM } = r.ride
    for (let s = 101; s <= 400; s++) r.add(fix(s, 500 + (s % 2 ? 3 : 0), { speed: 0 }))
    expect(r.ride.distanceM).toBeCloseTo(distanceM, 0)
    expect(r.ride.movingMs).toBe(100_000)
  })

  it('wandering far while still adds nothing when the phone says it is still', () => {
    const r = recorder()
    go(r, 0, 100, 0)
    // up to 25 m away and back, over and over, as in a street between buildings
    for (let s = 101; s <= 700; s++) r.add(fix(s, 500 + 25 * Math.sin(s / 15), { speed: 0.2, accuracy: 12 }))
    expect(r.ride.distanceM).toBeCloseTo(500, -1)
    expect(r.ride.movingMs).toBe(100_000)
    go(r, 701, 800, 505)
    expect(r.ride.distanceM).toBeCloseTo(1000, -1)
  })

  it('without the speed from the phone, still measures a ride, and no small wandering', () => {
    const r = recorder()
    for (let s = 0; s <= 200; s++) r.add(fix(s, s * 5))
    expect(Math.abs(r.ride.distanceM - 1000)).toBeLessThan(15)
    expect(r.ride.movingMs).toBeGreaterThan(195_000)
    const { distanceM, movingMs } = r.ride
    for (let s = 201; s <= 600; s++) r.add(fix(s, 1000 + 5 * Math.sin(s / 10), { accuracy: 10 }))
    expect(r.ride.distanceM - distanceM).toBeLessThan(15)
    expect(r.ride.movingMs - movingMs).toBeLessThan(5000)
  })

  it('leaves out imprecise readings, jumps (also after a stop) and places from before the start', () => {
    const r = recorder()
    expect(r.add(fix(-60, 5000))).toBe(false)
    go(r, 0, 100, 0)
    for (let s = 101; s <= 160; s++) r.add(fix(s, 500, { speed: 0 }))
    expect(r.add(fix(161, 600, { accuracy: 80 }))).toBe(false)
    expect(r.add(fix(162, 1400))).toBe(false)
    expect(r.ride.distanceM).toBeCloseTo(500, -1)
  })

  it('bridges a stretch without GPS with a straight line, and says the distance is approximate', () => {
    const r = recorder()
    go(r, 0, 100, 0)
    expect(rideApproximate(r.ride)).toBe(false)
    go(r, 160, 200, 800)
    expect(r.ride.distanceM).toBeCloseTo(1000, -1)
    expect(r.ride.gapM).toBeCloseTo(300, -1)
    expect(r.ride.movingMs).toBe(200_000)
    expect(rideApproximate(r.ride)).toBe(true)
  })

  it('a stop without GPS (the phone locked at a café) is neither moving time nor approximate', () => {
    const r = recorder()
    go(r, 0, 100, 0)
    r.add(fix(1000, 503, { speed: 0 }))
    expect(r.ride.movingMs).toBe(100_000)
    expect(rideApproximate(r.ride)).toBe(false)
  })

  it('a pause counts neither its time nor what is moved in it', () => {
    const r = recorder()
    go(r, 0, 100, 0)
    r.pause(START + 100_000)
    expect(r.add(fix(150, 2000))).toBe(false)
    expect(rideElapsedMs(r.ride, START + 150_000)).toBe(100_000)
    r.resume(START + 200_000)
    go(r, 200, 300, 3000)
    expect(r.ride.distanceM).toBeCloseTo(1000, -1)
    expect(rideElapsedMs(r.ride, START + 300_000)).toBe(200_000)
    expect(r.ride.track).toHaveLength(2)
    r.finish(START + 300_000)
    expect(rideElapsedMs(r.ride, START + 900_000)).toBe(200_000)
  })

  it('finished while paused, it ended at the pause', () => {
    const r = recorder()
    go(r, 0, 100, 0)
    r.pause(START + 100_000)
    r.finish(START + 500_000)
    expect(r.ride.finishedAt).toBe(START + 100_000)
    expect(r.ride.pausedAt).toBeUndefined()
  })

  it('picks up a ride the app was closed on', () => {
    const r = recorder()
    go(r, 0, 100, 0)
    const again = new RideRecorder(structuredClone(r.ride))
    go(again, 130, 200, 650)
    expect(again.ride.distanceM).toBeCloseTo(1000, -1)
    expect(again.ride.gapM).toBeCloseTo(150, -1)
  })
})

describe('isLongestRide', () => {
  const ride = (id: string, startedAt: number, distanceM: number) => ({ ...newRide(id, startedAt), distanceM })
  it('a run is not measured against bike rides', () => {
    const at = (id: string, startedAt: number, distanceM: number, kind: 'bike' | 'run') => ({ ...newRide(id, startedAt, kind), distanceM })
    const rides = [at('a', 1, 20_000, 'bike'), at('b', 2, 4000, 'run'), at('c', 3, 5000, 'run')]
    expect(isLongestRide(rides[1], rides)).toBe(false)
    expect(isLongestRide(rides[2], rides)).toBe(true)
  })

  it('compares with the earlier rides only, and the first one is none', () => {
    const [a, b, c] = [ride('a', 1, 5000), ride('b', 2, 8000), ride('c', 3, 9000)]
    expect(isLongestRide(a, [c, b, a])).toBe(false)
    expect(isLongestRide(b, [c, b, a])).toBe(true)
  })
})

describe('routeDrawing', () => {
  it('fits the route in the box, north up and in proportion', () => {
    const d = routeDrawing([[[60, 10, 1], [60.01, 10.02, 2]]], 300, 120, 10)!
    expect(d.start.y).toBeCloseTo(110)
    expect(d.end.y).toBeCloseTo(10)
    // at 60° north, 0.02° of longitude is as long as 0.01° of latitude
    expect(d.end.x - d.start.x).toBeCloseTo(100, 0)
    expect(d.path.startsWith('M')).toBe(true)
  })
  it('draws nothing without a route', () => {
    expect(routeDrawing([[]], 300, 120, 10)).toBeUndefined()
  })
})

describe('cardio totals', () => {
  it('adds up rides and runs apart, the kinds done only, rides first', () => {
    const r = (kind: 'run' | undefined, km: number, min: number) => ({ kind, distanceM: km * 1000, movingMs: min * 60_000 })
    expect(cardioTotals([r('run', 5, 30), r(undefined, 20, 60), r('run', 3, 20)])).toEqual([
      { kind: 'bike', count: 1, distanceM: 20_000, movingMs: 3_600_000 },
      { kind: 'run', count: 2, distanceM: 8000, movingMs: 3_000_000 },
    ])
    expect(cardioTotals([r('run', 5, 30)]).map((k) => k.kind)).toEqual(['run'])
    expect(cardioTotals([])).toEqual([])
  })
})
