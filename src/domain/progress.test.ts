import { describe, expect, it } from 'vitest'
import {
  MIN_RECORD_REPS,
  repsFrontier,
  repsToBeat,
  recordHints,
  markPersonalRecords,
  recordTargets,
  metricValue,
  personalRecords,
  recentProgressions,
  recordWorkoutIds,
  summarizeSession,
  summarizeSessions,
  weekProgress,
  weekRecordsFromDigests,
  exerciseDigest,
  headlineRecord,
  withRecordsBefore,
  withSets,
  recordTieKg,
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
    // the best set by weight × reps is not the heaviest one: 70 × 12 beats 90 × 5
    expect(metricValue(s, 'bestSet')).toBe(840)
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
        { weightKg: 102.5, reps: 3 }, // heavier, but 3 reps: no record (a heavier load alone is none)
        { weightKg: 102.5, reps: 6 }, // e1RM 123 is a record, and more reps than set 2 at 102.5
        { weightKg: 102.5, reps: 6 }, // ties the new record: nothing
        { weightKg: 110, reps: 0 }, // not done
      ],
      before,
    )
    expect(marks).toEqual([[], [], ['e1rm', 'reps'], [], []])
  })

  it('marks nothing without previous history', () => {
    expect(markPersonalRecords([{ weightKg: 100, reps: 5 }], {})).toEqual([[]])
  })
})

describe('recordTieKg', () => {
  it('a set at exactly the load a hint shows is no record, a hair heavier is', () => {
    // 65 × 11: the record's own load and reps tie it; the hints show the same rounded loads
    const best = personalRecords(summarizeSessions([session('a', 1, [[65, 11]])])).bestE1rm!.valueKg
    expect(recordTieKg(best, 11)).toBe(65)
    const hint = recordHints(best, [8], 65, 2.5)[0]
    expect(hint.weightKg).toBe(recordTieKg(best, 8))
    const before = personalRecords(summarizeSessions([session('a', 1, [[65, 11]])]))
    expect(markPersonalRecords([{ weightKg: hint.weightKg, reps: 8 }], before)).toEqual([[]])
    expect(markPersonalRecords([{ weightKg: hint.weightKg + 0.01, reps: 8 }], before)).toEqual([['e1rm']])
  })

  it('in a workout, a later set at exactly the new record\'s hint is no second record', () => {
    const before = personalRecords(summarizeSessions([session('a', 1, [[60, 10]])]))
    const after = withSets(before, [{ weightKg: 66.6, reps: 10 }], day(2))
    const hint = recordHints(after.bestE1rm!.valueKg, [11], 60, 2.5)[0]
    expect(markPersonalRecords([{ weightKg: 66.6, reps: 10 }, { weightKg: hint.weightKg, reps: 11 }], before)).toEqual([['e1rm'], []])
  })
})

describe('withSets', () => {
  it('counts the sets done so far in a workout as records to beat', () => {
    const before = personalRecords(summarizeSessions([session('a', 1, [[60, 10], [65, 8]])]))
    const now = withSets(before, [{ weightKg: 70, reps: 10 }, { weightKg: 65, reps: 9 }], day(2))
    expect(now.bestE1rm?.set).toEqual({ weightKg: 70, reps: 10 })
    expect(repsToBeat(now.reps, 65)?.reps).toBe(10) // 70 x 10 is heavier: 65 needs 11
    expect(before.bestE1rm?.set).toEqual({ weightKg: 65, reps: 8 }) // left as it was
    expect(withSets(before, [{ weightKg: 70, reps: 0 }], day(2))).toBe(before)
  })
})

describe('withRecordsBefore', () => {
  it('gives each session the same records as recomputing them from the sessions before it', () => {
    // out of order on purpose, with uneven loads, reps and a few-rep set
    const sessions = summarizeSessions([
      session('c', 5, [[70, 8], [72.5, 6]]),
      session('a', 1, [[60, 10], [65, 8]]),
      session('e', 9, [[75, 3], [70, 10], [65, 12]]),
      session('b', 3, [[62.5, 10], [65, 9]]),
      session('d', 7, [[70, 9], [60, 15]]),
    ])
    const pairs = withRecordsBefore(sessions)
    expect(pairs.map((x) => x.session.workoutId)).toEqual(['a', 'b', 'c', 'd', 'e'])
    pairs.forEach(({ before }, i) => expect(before).toEqual(personalRecords(sessions.slice(0, i))))
  })
})

describe('recordWorkoutIds', () => {
  it('lists the workouts that beat everything before them, never the first', () => {
    const summaries = summarizeSessions([
      session('a', 1, [[100, 5]]),
      session('b', 2, [[100, 4]]),
      session('c', 3, [[105, 1]]), // heavier, a single: no record
      session('d', 4, [[100, 8]]),
    ])
    expect([...recordWorkoutIds(summaries)].sort()).toEqual(['d'])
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
      expect(estimatedOneRepMax(t.weightKg, t.reps - 1)).toBeLessThanOrEqual(best + 1e-9)
      expect(t.reps).toBeGreaterThanOrEqual(MIN_RECORD_REPS) // 115 and 120 would take fewer: left out
    }
  })
  it('leaves out weights needing too many reps, and zero', () => {
    expect(recordTargets(120, [0, 50, 100])).toEqual([{ weightKg: 100, reps: 7 }])
  })
})

describe('recentProgressions', () => {
  const sessions = (tops: number[], start = 0) =>
    summarizeSessions(tops.map((kg, i) => ({ workoutId: `w${start + i}`, date: start + i, sets: [{ weightKg: kg, reps: 8 }] })))

  it('keeps the loads of the latest load records, the last three, newest record first', () => {
    const picked = recentProgressions(
      new Map([
        ['curl', sessions([20, 20, 22, 21, 24, 26], 0)], // last raise at day 5
        ['bench', sessions([60, 65], 10)], // last raise at day 11
        ['flat', sessions([40, 40, 38], 20)], // never rose
        ['plank', sessions([0, 0], 30)], // bodyweight
      ]),
    )
    const at8 = (...kgs: number[]) => kgs.map((weightKg) => ({ weightKg, reps: 8 }))
    expect(picked).toEqual([
      { exerciseId: 'bench', values: at8(60, 65), lastRaiseAt: 11 },
      { exerciseId: 'curl', values: at8(22, 24, 26), lastRaiseAt: 5 },
    ])
  })

  it('shows a reps record as load×reps, like the workout summary', () => {
    const lifts = (list: [number, number][]) =>
      summarizeSessions(list.map(([weightKg, reps], i) => ({ workoutId: `r${i}`, date: 100 + i, sets: [{ weightKg, reps }] })))
    // 40×8 → 40×10 → 40×12: reps records only
    expect(recentProgressions(new Map([['bench', lifts([[40, 8], [40, 10], [40, 12]])]]))).toEqual([
      { exerciseId: 'bench', values: [{ weightKg: 40, reps: 8 }, { weightKg: 40, reps: 10 }, { weightKg: 40, reps: 12 }], lastRaiseAt: 102 },
    ])
    // a reps record below the best 10RM (50 × 8) starts its own run (40 × 10 is a first time at 40)
    const lighter = lifts([[50, 8], [40, 10], [40, 11]])
    expect(recentProgressions(new Map([['bench', lighter]]))[0].values).toEqual([
      { weightKg: 40, reps: 10 },
      { weightKg: 40, reps: 11 },
    ])
    // and a later 10RM record takes over again
    const again = lifts([[50, 8], [40, 10], [40, 11], [52.5, 8]])
    expect(recentProgressions(new Map([['bench', again]]))[0].values).toEqual([
      { weightKg: 50, reps: 8 },
      { weightKg: 52.5, reps: 8 },
    ])
  })

  it('ranks by the latest record of any kind', () => {
    const picked = recentProgressions(
      new Map([
        ['load', sessions([60, 65], 0)], // load record at 1
        ['reps', summarizeSessions([0, 1].map((i) => ({ workoutId: `x${i}`, date: 5 + i, sets: [{ weightKg: 20, reps: 8 + i * 4 }] })))], // reps record at 6
      ]),
    )
    expect(picked.map((p) => p.exerciseId)).toEqual(['reps', 'load'])
  })

  it('returns at most three exercises', () => {
    const many = new Map([1, 2, 3, 4].map((n) => [`e${n}`, sessions([10, 10 + n], n * 10)] as const))
    expect(recentProgressions(many).map((p) => p.exerciseId)).toEqual(['e4', 'e3', 'e2'])
  })
})

describe('weekProgress', () => {
  // the week of 5–11 January 2026, Monday first
  const from = day(5)
  const to = day(12)
  const summaries = (list: [string, number, [number, number][]][]) => summarizeSessions(list.map(([id, d, sets]) => session(id, d, sets)))

  it('counts the workouts and the record sessions in the week, and lists those records, largest rise first', () => {
    const bench = summaries([
      ['a', 1, [[60, 8]]],
      ['b', 6, [[65, 6]]],
      ['c', 8, [[65, 8]]],
    ])
    const squat = summaries([
      ['a', 2, [[80, 5]]],
      ['b', 6, [[82.5, 5]]],
    ])
    expect(weekProgress(new Map([['bench', bench], ['squat', squat]]), [day(1), day(2), day(6), day(8), day(12)], from, to)).toEqual({ workouts: 2, records: 3 })
    const list = weekRecordsFromDigests(new Map([['squat', exerciseDigest(squat)], ['bench', exerciseDigest(bench)]]), from, to)
    expect(list.map((r) => [r.exerciseId, r.date])).toEqual([['bench', day(8)], ['squat', day(6)], ['bench', day(6)]])
    // 65×6 → 65×8: the 10RM 58.5 → 61.75
    expect(list[0]).toMatchObject({ kind: 'e1rm', before: { weightKg: 65, reps: 6 }, now: { weightKg: 65, reps: 8 } })
    expect(list[0].fromKg).toBeCloseTo(58.5)
    expect(list[0].toKg).toBeCloseTo(61.75)
  })

  it('lists the reps records after the 10RM ones, also one beaten within the same workout', () => {
    const row = summaries([
      ['a', 1, [[60, 8]]],
      ['b', 6, [[40, 9], [40, 11]]], // 40 for the first time, then more reps at it
    ])
    const curl = summaries([
      ['a', 1, [[10, 10]]],
      ['b', 7, [[10, 11]]],
    ])
    const digests = new Map([['row', exerciseDigest(row)], ['curl', exerciseDigest(curl)]])
    const list = weekRecordsFromDigests(digests, from, to)
    expect(list.map((r) => [r.exerciseId, r.kind])).toEqual([['curl', 'e1rm'], ['row', 'reps']])
    expect(list[1]).toMatchObject({ before: { reps: 9 }, now: { reps: 11 } })
  })

  it('has no records for a first session or a lighter week', () => {
    const fresh = summaries([['b', 6, [[50, 10]]]])
    const lighter = summaries([
      ['a', 1, [[70, 5]]],
      ['b', 7, [[60, 5]]],
    ])
    expect(weekProgress(new Map([['fresh', fresh], ['lighter', lighter]]), [day(6), day(7)], from, to)).toEqual({ workouts: 2, records: 0 })
  })
})

describe('recordHints', () => {
  const best = estimatedOneRepMax(40, 10) // 53.3

  it('gives the load to beat at each number of reps the sets have, from 5 reps', () => {
    // the 3 reps make no record
    const hints = recordHints(best, [8, 8, 12, 3, 20], 40, 2.5)
    expect(hints.map((h) => [h.reps, h.above])).toEqual([
      [8, true],
      [12, true],
      [20, true],
    ])
    // to 0.01 kg, as shown
    expect(hints[0].weightKg).toBe(42.11)
    expect(hints[2].weightKg).toBe(32)
    // each ties the record: any load above it beats it
    for (const h of hints) expect(estimatedOneRepMax(h.weightKg, h.reps)).toBeCloseTo(best, 1)
  })

  it('without sets of 5 reps or more, suggests ways from the record weight', () => {
    expect(recordHints(best, [], 40, 2.5)).toEqual([
      { weightKg: 40, reps: 11 },
      { weightKg: 42.5, reps: 8 },
      { weightKg: 45, reps: 6 },
    ])
    expect(recordHints(best, [3, 4, 0], 40, 2.5)).toEqual(recordHints(best, [], 40, 2.5))
    expect(recordHints(best, [10, 10, 0], 40, 2.5)).toEqual([{ weightKg: 40, reps: 10, above: true }])
  })

  it('a light record: above 5 kg × 10, or one rep more', () => {
    // 5 kg × 10 before: above 5 kg at 10 reps; without sets, 5 kg × 11 (7.5 and 10 kg would need fewer than 5 reps)
    expect(recordHints(estimatedOneRepMax(5, 10), [10], 5, 2.5)).toEqual([{ weightKg: 5, reps: 10, above: true }])
    expect(recordHints(estimatedOneRepMax(5, 10), [], 5, 2.5)).toEqual([{ weightKg: 5, reps: 11 }])
  })
})

describe('reps records', () => {
  // 70 × 9 (e1RM 91), 65 × 10 and 60 × 9 before
  const before = personalRecords(summarizeSessions([session('a', 1, [[70, 9], [65, 10], [60, 9]])]))

  it('marks more reps than ever at a weight lifted before, or heavier', () => {
    const marks = markPersonalRecords(
      [
        { weightKg: 65, reps: 11 }, // more than 65 × 10 (e1RM 88.8, below 91): a reps record only
        { weightKg: 60, reps: 11 }, // 65 × 11 now covers 60: no record
        { weightKg: 62.5, reps: 12 }, // a first time at 62.5: no record
        { weightKg: 70, reps: 9 }, // ties 70 × 9: nothing
      ],
      before,
    )
    expect(marks).toEqual([['reps'], [], [], []])
  })

  it('beats the most reps at that weight or heavier', () => {
    expect(repsToBeat(before.reps, 65)).toMatchObject({ weightKg: 65, reps: 10 })
    expect(repsToBeat(before.reps, 60)).toMatchObject({ weightKg: 65, reps: 10 })
    expect(repsToBeat(before.reps, 62.5)).toBeUndefined()
  })

  it('lists the records still standing, heaviest first', () => {
    // 60 × 9 is covered by 65 × 10
    expect(repsFrontier(before.reps).map((r) => [r.weightKg, r.reps])).toEqual([
      [70, 9],
      [65, 10],
    ])
  })
})

describe('records need enough reps', () => {
  it('a heavier load with few reps is no record; with enough reps it is', () => {
    const before = personalRecords(summarizeSessions([session('a', 1, [[10, 10]])]))
    expect(markPersonalRecords([{ weightKg: 15, reps: 2 }], before)).toEqual([[]])
    expect(markPersonalRecords([{ weightKg: 12.5, reps: 8 }], before)).toEqual([['e1rm']])
  })

  it('a workout with no set of enough reps has no 10RM, and sets no bar to beat', () => {
    const heavy = summarizeSession(session('a', 1, [[15, 2], [15, 3]]))!
    expect(heavy.bestE1rmKg).toBe(0)
    expect(heavy.bestE1rmSet).toBeUndefined()
    const records = personalRecords(summarizeSessions([session('a', 1, [[15, 2]]), session('b', 2, [[10, 10]])]))
    expect(records.bestE1rm?.set).toEqual({ weightKg: 10, reps: 10 })
  })
})

describe('sets of few reps', () => {
  it('count for the top weight and the best set (weight × reps), not for the 10RM', () => {
    const s = summarizeSession(session('a', 1, [[60, 10], [80, 3]]))!
    expect(metricValue(s, 'topWeight')).toBe(80)
    expect(s.topWeightReps).toBe(3)
    expect(metricValue(s, 'bestSet')).toBe(600) // 60 × 10 beats 80 × 3 = 240
    expect(metricValue(summarizeSession(session('b', 2, [[80, 4]]))!, 'bestSet')).toBe(320)
    expect(s.bestE1rmSet).toEqual({ weightKg: 60, reps: 10 })
    expect(personalRecords([s]).heaviest).toMatchObject({ weightKg: 80, reps: 3 })
  })
})

describe('best set record', () => {
  it('is the most weight × reps in one set ever', () => {
    const records = personalRecords(summarizeSessions([session('a', 1, [[60, 10], [70, 5]]), session('b', 2, [[40, 20]])]))
    expect(records.bestSet?.set).toEqual({ weightKg: 40, reps: 20 }) // 800 beats 600
  })
})

describe('bodyweight (no load)', () => {
  const past = [session('a', 1, [[0, 22], [0, 18]]), session('b', 2, [[0, 20], [0, 25]])]
  it('has no 10RM, so no 0 kg hint and no tie keeping an old set', () => {
    const records = personalRecords(summarizeSessions(past))
    expect(records.bestE1rm).toBeUndefined()
  })
  it('names the most reps as its record', () => {
    const records = personalRecords(summarizeSessions(past))
    expect(headlineRecord(records)).toEqual({ weightKg: 0, reps: 25 })
    expect(records.bestSet?.set).toEqual({ weightKg: 0, reps: 25 })
  })
  it('beats it with more reps in one set', () => {
    const records = personalRecords(summarizeSessions(past))
    expect(markPersonalRecords([{ weightKg: 0, reps: 24 }, { weightKg: 0, reps: 26 }], records)).toEqual([[], ['reps']])
  })
  it('keeps the 10RM record as the headline once a load was used', () => {
    const records = personalRecords(summarizeSessions([...past, session('c', 3, [[10, 12]])]))
    expect(headlineRecord(records)).toEqual({ weightKg: 10, reps: 12 })
  })
})
