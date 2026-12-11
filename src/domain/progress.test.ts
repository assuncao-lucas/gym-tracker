import { describe, expect, it } from 'vitest'
import {
  markPersonalRecords,
  recordTargets,
  metricValue,
  personalRecords,
  recentProgressions,
  recordWorkoutIds,
  summarizeSession,
  summarizeSessions,
  type Session,
} from './progress'
import { estimatedOneRepMax } from './calc'

const day = (n: number) => Date.UTC(2026, 0, n)
const session = (id: string, d: number, sets: [number, number][]): Session => ({
  workoutId: id,
  date: day(d),
  sets: sets.map(([weightKg, reps]) => ({ weightKg, reps })),
})

describe('summarizeSession', () => {
  it('finds the top weight (most reps at it), the best e1RM set and the volume', () => {
    const s = summarizeSession(session('w', 1, [[80, 8], [90, 3], [90, 5], [70, 12]]))!
    expect(s.topWeightKg).toBe(90)
    expect(s.topWeightReps).toBe(5)
    expect(s.bestE1rmKg).toBeCloseTo(105) // 90 × (1 + 5/30)
    expect(s.bestE1rmSet).toEqual({ weightKg: 90, reps: 5 })
    expect(s.volumeKg).toBe(80 * 8 + 90 * 3 + 90 * 5 + 70 * 12)
    expect(metricValue(s, 'topWeight')).toBe(90)
  })

  it('ignores 0-rep sets and returns undefined when none are left', () => {
    expect(summarizeSession(session('w', 1, [[100, 0]]))).toBeUndefined()
    expect(summarizeSession(session('w', 1, [[100, 0], [60, 10]]))!.topWeightKg).toBe(60)
  })
})

describe('personalRecords', () => {
  it('takes the bests over all sessions, keeping the date they were first set', () => {
    const summaries = summarizeSessions([
      session('b', 2, [[100, 5]]),
      session('a', 1, [[100, 5], [60, 20]]),
      session('c', 3, [[95, 8]]),
    ])
    expect(summaries.map((s) => s.workoutId)).toEqual(['a', 'b', 'c'])
    const r = personalRecords(summaries)
    expect(r.heaviest).toEqual({ weightKg: 100, reps: 5, date: day(1) })
    expect(r.bestE1rm?.date).toBe(day(3)) // 95 × (1 + 8/30) ≈ 120.3 > 100 × (1 + 5/30) ≈ 116.7
    expect(r.mostVolume?.date).toBe(day(1))
  })

  it('is empty with no sessions', () => {
    expect(personalRecords([])).toEqual({})
  })
})

describe('markPersonalRecords', () => {
  const before = personalRecords(summarizeSessions([session('a', 1, [[100, 5]])]))

  it('marks only the set that raised a record, counting earlier sets of the same workout', () => {
    const marks = markPersonalRecords(
      [
        { weightKg: 100, reps: 5 }, // ties: nothing
        { weightKg: 102.5, reps: 3 }, // heavier; e1RM 111 < 116.7
        { weightKg: 102.5, reps: 6 }, // not heavier than set 2; e1RM 123 is a record
        { weightKg: 102.5, reps: 6 }, // ties the new record: nothing
        { weightKg: 110, reps: 0 }, // not done
      ],
      before,
    )
    expect(marks).toEqual([[], ['weight'], ['e1rm'], [], []])
  })

  it('marks nothing without previous history', () => {
    expect(markPersonalRecords([{ weightKg: 100, reps: 5 }], {})).toEqual([[]])
  })
})

describe('recordWorkoutIds', () => {
  it('lists the workouts that beat everything before them, never the first', () => {
    const summaries = summarizeSessions([
      session('a', 1, [[100, 5]]),
      session('b', 2, [[100, 4]]),
      session('c', 3, [[105, 1]]),
      session('d', 4, [[100, 8]]),
    ])
    expect([...recordWorkoutIds(summaries)].sort()).toEqual(['c', 'd'])
  })
})

describe('recordTargets', () => {
  it('finds the fewest reps that beat the best estimated 1RM', () => {
    // best 100 × (1 + 5/30) ≈ 116.67
    const best = 100 * (1 + 5 / 30)
    expect(recordTargets(best, [100, 102.5])).toEqual([
      { weightKg: 100, reps: 6 }, // 120 > 116.67 (5 reps only ties)
      { weightKg: 102.5, reps: 5 }, // 119.6
    ])
    for (const t of recordTargets(best, [60, 80, 100, 115, 120])) {
      expect(estimatedOneRepMax(t.weightKg, t.reps)).toBeGreaterThan(best)
      if (t.reps > 1) expect(estimatedOneRepMax(t.weightKg, t.reps - 1)).toBeLessThanOrEqual(best + 1e-9)
    }
  })
  it('leaves out weights needing too many reps, and zero', () => {
    expect(recordTargets(120, [0, 50, 100])).toEqual([{ weightKg: 100, reps: 7 }])
  })
})

describe('recentProgressions', () => {
  const sessions = (tops: number[], start = 0) =>
    summarizeSessions(tops.map((kg, i) => ({ workoutId: `w${start + i}`, date: start + i, sets: [{ weightKg: kg, reps: 8 }] })))

  it('keeps the weights at which the top weight rose, the last three, newest raise first', () => {
    const picked = recentProgressions(
      new Map([
        ['curl', sessions([20, 20, 22, 21, 24, 26], 0)], // last raise at day 5
        ['bench', sessions([60, 65], 10)], // last raise at day 11
        ['flat', sessions([40, 40, 38], 20)], // never rose
        ['plank', sessions([0, 0], 30)], // bodyweight
      ]),
    )
    expect(picked).toEqual([
      { exerciseId: 'bench', loadsKg: [60, 65], lastRaiseAt: 11 },
      { exerciseId: 'curl', loadsKg: [22, 24, 26], lastRaiseAt: 5 },
    ])
  })

  it('returns at most three exercises', () => {
    const many = new Map([1, 2, 3, 4].map((n) => [`e${n}`, sessions([10, 10 + n], n * 10)] as const))
    expect(recentProgressions(many).map((p) => p.exerciseId)).toEqual(['e4', 'e3', 'e2'])
  })
})
