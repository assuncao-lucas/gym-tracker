import { describe, expect, it } from 'vitest'
import type { Exercise, Routine } from './types'
import { planRuns, routineGroups, routinesForDay, safeWeekdays, startOfDay, weekdayName } from './weekdays'

const routine = (id: string, extra: Partial<Routine> = {}): Routine =>
  ({ id, name: id, exerciseIds: [], createdAt: 0, updatedAt: 0, ...extra }) as Routine

// Monday 14 December 2026, 10:00 local time
const monday = new Date(2026, 11, 14, 10).getTime()

describe('week plan', () => {
  it('lists the routines planned for the day', () => {
    const list = [routine('a', { weekdays: [1, 3] }), routine('b', { weekdays: [2] }), routine('c')]
    expect(routinesForDay(list, monday).map((r) => r.id)).toEqual(['a'])
  })

  it('runs until the end day, inclusive', () => {
    const r = routine('a', { weekdays: [1], planUntil: startOfDay(monday) })
    expect(planRuns(r, monday)).toBe(true)
    expect(planRuns(r, monday + 7 * 86400000)).toBe(false)
    expect(planRuns(routine('b', { weekdays: [1] }), monday + 1e12)).toBe(true)
  })

  it('sanitizes weekdays', () => {
    expect(safeWeekdays([3, 1, 3, 9, -1, 'x'])).toEqual([1, 3])
    expect(safeWeekdays([])).toBeUndefined()
  })

  it('names the days', () => {
    expect(weekdayName('en', 1)).toBe('Monday')
    expect(weekdayName('pt-BR', 0)).toBe('domingo')
  })
})

describe('routine groups', () => {
  it('gives every group the routine works, in order, other included', () => {
    const byId = new Map<string, Exercise>(
      [
        ['x', 'other'],
        ['y', 'chest'],
        ['z', 'chest'],
      ].map(([id, muscleGroup]) => [id, { id, muscleGroup } as Exercise]),
    )
    expect(routineGroups(routine('r', { exerciseIds: ['x', 'y', 'z', 'gone'] }), byId)).toEqual(['chest', 'other'])
  })
})
