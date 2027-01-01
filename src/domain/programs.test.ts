import { describe, expect, it } from 'vitest'
import { maxWeeksBack, nextRoutineId, parsePrograms, placeId, periodBounds, programOf, withProgram, type Program } from './programs'
import { exerciseProgress, programSummary } from './programSummary'
import { summarizeSessions } from './progress'

const DAY = 86_400_000
const p = (id: string, routineIds: string[], extra: Partial<Program> = {}): Program => ({ id, name: id, routineIds, startedAt: 0, ...extra })

describe('programs', () => {
  it('reads what it can, and leaves out the rest', () => {
    expect(parsePrograms('[{"id":"a","name":"A","routineIds":["r1",2],"startedAt":5},{"id":1},null]')).toEqual([{ id: 'a', name: 'A', routineIds: ['r1'], startedAt: 5 }])
    expect(parsePrograms('oops')).toEqual([])
    expect(parsePrograms(null)).toEqual([])
  })

  it('keeps a routine in one active plan: saving takes it from the other, not from an archived one', () => {
    const list = [p('old', ['r1'], { archivedAt: 9 }), p('a', ['r1', 'r2']), p('b', ['r3'])]
    const saved = withProgram(list, p('b', ['r3', 'r1']))
    expect(saved.map((x) => [x.id, x.routineIds])).toEqual([
      ['old', ['r1']],
      ['a', ['r2']],
      ['b', ['r3', 'r1']],
    ])
    expect(programOf(saved, 'r1')?.id).toBe('b')
    expect(withProgram(saved, p('c', [])).at(-1)?.id).toBe('c')
  })

  it('suggests the routine after the last one done, around to the first', () => {
    const plan = p('a', ['A', 'B', 'C'])
    const alive = new Set(['A', 'B', 'C'])
    expect(nextRoutineId(plan, [], alive)).toBe('A')
    expect(nextRoutineId(plan, [{ routineIds: ['x'] }, { routineIds: ['B'] }], alive)).toBe('C')
    expect(nextRoutineId(plan, [{ routineIds: ['C'] }], alive)).toBe('A')
    // a deleted routine is skipped
    expect(nextRoutineId(plan, [{ routineIds: ['A'] }], new Set(['A', 'C']))).toBe('C')
    expect(nextRoutineId(p('e', []), [], alive)).toBeUndefined()
  })

  it('bounds its periods by its start, and by its archiving', () => {
    const plan = p('a', [], { startedAt: 10 * DAY })
    expect(periodBounds(plan, 'start', 100 * DAY)).toEqual({ from: 10 * DAY, to: 100 * DAY })
    expect(periodBounds(plan, 4, 100 * DAY)).toEqual({ from: 72 * DAY, to: 100 * DAY })
    expect(periodBounds(plan, 12, 50 * DAY)).toEqual({ from: 10 * DAY, to: 50 * DAY })
    expect(periodBounds({ ...plan, archivedAt: 40 * DAY }, 'start', 100 * DAY)).toEqual({ from: 10 * DAY, to: 40 * DAY })
    // weeks back: as many whole weeks as the plan has run (to its archiving)
    expect(maxWeeksBack(plan, 31 * DAY)).toBe(3)
    expect(maxWeeksBack(plan, 30 * DAY)).toBe(2)
    expect(maxWeeksBack(plan, 12 * DAY)).toBe(0)
    expect(maxWeeksBack({ ...plan, archivedAt: 24 * DAY }, 100 * DAY)).toBe(2)
    expect(periodBounds(plan, 3, 31 * DAY)).toEqual({ from: 10 * DAY, to: 31 * DAY })
  })
})

describe('program summary', () => {
  const s = (d: number, sets: [number, number][]) => ({ workoutId: `w${d}`, date: d * DAY, sets: sets.map(([weightKg, reps]) => ({ weightKg, reps })) })

  it('compares the 10RM of the first and last workouts in the period, and counts its records', () => {
    const summaries = summarizeSessions([s(1, [[40, 10]]), s(10, [[42.5, 10]]), s(20, [[45, 10]]), s(30, [[45, 8]])])
    const e = exerciseProgress('x', summaries, 5 * DAY, 31 * DAY)
    expect(e).toMatchObject({ sessions: 3, kind: 'e1rm', first: { weightKg: 42.5, reps: 10 }, last: { weightKg: 45, reps: 8 }, records: 2 })
    expect(e.changePct).toBeCloseTo(((45 * (1 + 8 / 30)) / (42.5 * (1 + 10 / 30)) - 1) * 100)
  })

  it('compares reps for an exercise without a load', () => {
    const e = exerciseProgress('x', summarizeSessions([s(1, [[0, 20], [0, 22]]), s(8, [[0, 25]])]), 0, 10 * DAY)
    expect(e).toMatchObject({ kind: 'reps', first: { weightKg: 0, reps: 22 }, last: { weightKg: 0, reps: 25 } })
    expect(e.changePct).toBeCloseTo((25 / 22 - 1) * 100)
  })

  it('sums the workouts against the period before, per routine with the largest rise first', () => {
    const summary = programSummary({
      routines: [
        { id: 'A', exerciseIds: ['x', 'y', 'z'] },
        { id: 'B', exerciseIds: ['x', 'w'] },
      ],
      summariesByExercise: new Map([
        ['x', summarizeSessions([s(15, [[40, 10]]), s(20, [[44, 10]])])],
        ['y', summarizeSessions([s(15, [[40, 10]]), s(20, [[50, 10]])])],
        ['w', summarizeSessions([s(16, [[10, 10]])])],
      ]),
      workouts: [
        { startedAt: 3 * DAY, routineIds: ['A'], sets: 5, volumeKg: 100 },
        { startedAt: 15 * DAY, routineIds: ['A'], sets: 6, volumeKg: 200 },
        { startedAt: 16 * DAY, routineIds: ['B'], sets: 4, volumeKg: 50 },
      ],
      from: 14 * DAY,
      to: 28 * DAY,
    })
    expect(summary.totals).toEqual({ workouts: 2, sets: 10, volumeKg: 250 })
    expect(summary.before).toEqual({ workouts: 1, sets: 5, volumeKg: 100 })
    expect(summary.perWeek).toBe(1)
    expect(summary.routines.map((r) => [r.routineId, r.exercises.map((e) => e.exerciseId)])).toEqual([
      ['A', ['y', 'x', 'z']],
      ['B', ['w']],
    ])
  })
})

describe('placing a dropped routine', () => {
  it('goes before the one given, or after the other, or at the end', () => {
    expect(placeId(['a', 'b', 'c'], 'c', 'a')).toEqual(['c', 'a', 'b'])
    expect(placeId(['a', 'b', 'c'], 'a', undefined, 'b')).toEqual(['b', 'a', 'c'])
    expect(placeId(['a', 'b'], 'x', 'b')).toEqual(['a', 'x', 'b'])
    expect(placeId(['a', 'b'], 'x')).toEqual(['a', 'b', 'x'])
    expect(placeId(['a', 'b'], 'a', 'gone', 'gone too')).toEqual(['b', 'a'])
  })
})
