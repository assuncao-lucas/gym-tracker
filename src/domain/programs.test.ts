import { describe, expect, it } from 'vitest'
import { calendarWeeks, maxWeeksBack, nextRoutineId, parsePrograms, placeId, periodBounds, programOf, withProgram, type Program } from './programs'
import { exerciseProgress, programSummary } from './programSummary'
import { summarizeSessions } from './progress'

const HOUR = 3_600_000
/** Local midnight, d days after Sunday 6 Dec 2026. */
const T = (d: number) => new Date(2026, 11, 6 + d).getTime()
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

  it('counts calendar weeks from the plan\'s start, and bounds its periods by its start and archiving', () => {
    // Sunday 20 Dec 2026, 10:00; "today" Friday 1 Jan 2027, 15:00
    const start = T(14) + 10 * HOUR
    const end = T(26) + 15 * HOUR
    const plan = p('a', [], { startedAt: start })
    expect(periodBounds(plan, 'start', end, 0)).toEqual({ from: start, to: end })
    // weeks from Sunday: 20–26 Dec and 27 Dec–2 Jan
    expect(maxWeeksBack(plan, end, 0)).toBe(2)
    expect(periodBounds(plan, 1, end, 0)).toEqual({ from: T(21), to: end })
    expect(periodBounds(plan, 2, end, 0)).toEqual({ from: start, to: end })
    // weeks from Monday: 14–20 Dec, 21–27 Dec and 28 Dec–3 Jan
    expect(maxWeeksBack(plan, end, 1)).toBe(3)
    expect(periodBounds(plan, 2, end, 1)).toEqual({ from: T(15), to: end })
    // the plan's first week alone; and up to its archiving
    expect(maxWeeksBack(plan, start + HOUR, 0)).toBe(1)
    expect(maxWeeksBack({ ...plan, archivedAt: T(20) + HOUR }, end, 0)).toBe(1)
    expect(periodBounds({ ...plan, archivedAt: T(20) + HOUR }, 'start', end, 0)).toEqual({ from: start, to: T(20) + HOUR })
    // a week ends at the start of the next
    expect(calendarWeeks(T(14), T(21), 0)).toBe(1)
    expect(calendarWeeks(T(14), T(21) + 1, 0)).toBe(2)
    expect(calendarWeeks(T(14), T(14), 0)).toBe(1)
  })
})

describe('program summary', () => {
  const s = (d: number, sets: [number, number][]) => ({ workoutId: `w${d}`, date: T(d), sets: sets.map(([weightKg, reps]) => ({ weightKg, reps })) })

  it('compares the 10RM of the first and last workouts in the period, and counts its records', () => {
    const summaries = summarizeSessions([s(1, [[40, 10]]), s(10, [[42.5, 10]]), s(20, [[45, 10]]), s(30, [[45, 8]])])
    const e = exerciseProgress('x', summaries, T(5), T(31))
    expect(e).toMatchObject({ sessions: 3, kind: 'e1rm', first: { weightKg: 42.5, reps: 10 }, last: { weightKg: 45, reps: 8 }, records: 2 })
    expect(e.changePct).toBeCloseTo(((45 * (1 + 8 / 30)) / (42.5 * (1 + 10 / 30)) - 1) * 100)
  })

  it('compares reps for an exercise without a load', () => {
    const e = exerciseProgress('x', summarizeSessions([s(1, [[0, 20], [0, 22]]), s(8, [[0, 25]])]), 0, T(10))
    expect(e).toMatchObject({ kind: 'reps', first: { weightKg: 0, reps: 22 }, last: { weightKg: 0, reps: 25 } })
    expect(e.changePct).toBeCloseTo((25 / 22 - 1) * 100)
  })

  it('sums the period\'s workouts, per routine with the largest rise first', () => {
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
        { startedAt: T(3), routineIds: ['A'], exerciseIds: ['x'], sets: 5, volumeKg: 100 },
        { startedAt: T(15), routineIds: ['A'], exerciseIds: ['x', 'y', 'v'], sets: 6, volumeKg: 200 },
        { startedAt: T(16), routineIds: ['B'], exerciseIds: ['w', 'u'], sets: 4, volumeKg: 50 },
      ],
      from: T(14),
      to: T(28),
      weekStart: 0,
    })
    expect(summary.totals).toEqual({ workouts: 2, sets: 10, volumeKg: 250 })
    expect(summary.perWeek).toBe(1)
    expect(summary.routines.map((r) => [r.routineId, r.exercises.map((e) => e.exerciseId)])).toEqual([
      ['A', ['y', 'x', 'z']],
      ['B', ['w']],
    ])
    // done in the period's workouts, in none of the routines (not those of the workouts before it)
    expect(summary.others.map((e) => e.exerciseId)).toEqual(['v', 'u'])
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
