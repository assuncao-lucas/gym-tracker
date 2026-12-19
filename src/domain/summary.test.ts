import { describe, expect, it } from 'vitest'
import type { Session } from './progress'
import { summarizeWorkout } from './summary'

const day = 86_400_000
const session = (date: number, ...sets: [number, number][]): Session => ({
  workoutId: `w${date}`,
  date,
  sets: sets.map(([weightKg, reps]) => ({ weightKg, reps })),
})

describe('summarizeWorkout', () => {
  const workout = { id: 'now', startedAt: 10 * day, finishedAt: 10 * day + 47 * 60_000 }

  it('totals the done sets and ranks muscle groups by sets', () => {
    const s = summarizeWorkout(
      workout,
      [
        { exerciseId: 'bench', muscleGroup: 'chest', sets: [{ weightKg: 60, reps: 10 }, { weightKg: 60, reps: 8 }] },
        { exerciseId: 'curl', muscleGroup: 'arms', sets: [{ weightKg: 12, reps: 12 }] },
        { exerciseId: 'fly', muscleGroup: 'chest', sets: [{ weightKg: 14, reps: 0 }] }, // nothing done
        { exerciseId: 'dip', muscleGroup: 'chest', sets: [{ weightKg: 0, reps: 10 }] }, // bodyweight
      ],
      new Map(),
    )
    expect(s.minutes).toBe(47)
    expect(s.sets).toBe(4)
    expect(s.volumeKg).toBe(60 * 18 + 12 * 12)
    expect(s.exercises.map((e) => [e.exerciseId, e.change])).toEqual([
      ['bench', 'first'],
      ['curl', 'first'],
      ['dip', 'first'],
    ])
    expect(s.muscleGroups).toEqual([
      { group: 'chest', sets: 3 },
      { group: 'arms', sets: 1 },
    ])
  })

  it('compares each top weight with last time and the all-time heaviest', () => {
    const before = new Map([
      ['bench', [session(1 * day, [70, 5]), session(5 * day, [65, 8])]], // heaviest 70, last 65
      ['squat', [session(2 * day, [80, 8])]],
      ['row', [session(3 * day, [50, 10])]],
      ['press', [session(4 * day, [30, 10])]],
    ])
    const s = summarizeWorkout(
      workout,
      [
        { exerciseId: 'bench', muscleGroup: 'chest', sets: [{ weightKg: 67.5, reps: 3 }] }, // up, below 70 and its 1RM
        { exerciseId: 'squat', muscleGroup: 'legs', sets: [{ weightKg: 85, reps: 6 }, { weightKg: 80, reps: 8 }] },
        { exerciseId: 'row', muscleGroup: 'back', sets: [{ weightKg: 45, reps: 12 }] },
        { exerciseId: 'press', muscleGroup: 'shoulders', sets: [{ weightKg: 30, reps: 10 }] },
      ],
      before,
    )
    expect(s.exercises.map((e) => [e.exerciseId, e.change, e.lastTopWeightKg])).toEqual([
      ['bench', 'up', 65], // 67.5 × 3: heavier than last time, but 3 reps make no record
      ['squat', 'record', 80], // 85 × 6 beats the 10RM of 80 × 8
      ['row', 'down', 50], // 45 × 12: a first time at 45, and below the 10RM of 50 × 10
      ['press', 'same', 30],
    ])
  })

  it('compares with last time by the estimated 10RM: fewer kilos for many more reps is up', () => {
    const before = new Map([
      ['curl', [session(1 * day, [25, 10]), session(5 * day, [22.5, 8])]], // all-time 10RM 33.3; last 28.5
      ['fly', [session(5 * day, [20, 10])]], // 26.7
      ['press', [session(5 * day, [30, 3])]], // no set of 5 reps: by the top weight
    ])
    const s = summarizeWorkout(
      workout,
      [
        { exerciseId: 'curl', muscleGroup: 'arms', sets: [{ weightKg: 20, reps: 15 }] }, // 30: up from last time, no record
        { exerciseId: 'fly', muscleGroup: 'chest', sets: [{ weightKg: 22.5, reps: 5 }] }, // 26.25: down, though heavier
        { exerciseId: 'press', muscleGroup: 'shoulders', sets: [{ weightKg: 27.5, reps: 10 }] },
      ],
      before,
    )
    expect(s.exercises.map((e) => [e.exerciseId, e.change, e.bestSets])).toEqual([
      ['curl', 'up', { before: { weightKg: 22.5, reps: 8 }, now: { weightKg: 20, reps: 15 } }],
      ['fly', 'down', { before: { weightKg: 20, reps: 10 }, now: { weightKg: 22.5, reps: 5 } }],
      ['press', 'down', undefined],
    ])
  })

  it('counts more reps at a weight (a better estimated 1RM) as a record, like the PR badges', () => {
    const before = new Map([['bench', [session(1 * day, [60, 8]), session(5 * day, [60, 8])]]])
    const s = summarizeWorkout(
      workout,
      [{ exerciseId: 'bench', muscleGroup: 'chest', sets: [{ weightKg: 60, reps: 10 }, { weightKg: 60, reps: 7 }] }],
      before,
    )
    expect(s.exercises[0]).toMatchObject({
      change: 'record',
      e1rmRecord: { before: { weightKg: 60, reps: 8 }, now: { weightKg: 60, reps: 10 } },
    })
  })

  it('reports a reps record: the record it beat and the set', () => {
    const before = new Map([['bench', [session(1 * day, [70, 9], [65, 10])]]])
    const s = summarizeWorkout(workout, [{ exerciseId: 'bench', muscleGroup: 'chest', sets: [{ weightKg: 65, reps: 11 }] }], before)
    expect(s.exercises[0].change).toBe('record')
    expect(s.exercises[0].repsRecord).toEqual({ before: { weightKg: 65, reps: 10 }, now: { weightKg: 65, reps: 11 } })
  })

  it('says it is a reps record also when the weight was first lifted earlier in the same workout', () => {
    const before = new Map([['squat', [session(1 * day, [100, 8])]]])
    const sets = [{ weightKg: 80, reps: 10 }, { weightKg: 80, reps: 12 }]
    const s = summarizeWorkout(workout, [{ exerciseId: 'squat', muscleGroup: 'legs', sets }], before)
    expect(s.exercises[0].change).toBe('record')
    expect(s.exercises[0].e1rmRecord).toBeUndefined()
    expect(s.exercises[0].repsRecord).toEqual({ before: { weightKg: 80, reps: 10 }, now: { weightKg: 80, reps: 12 } })
  })
})
