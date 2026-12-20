import { describe, expect, it } from 'vitest'
import type { Exercise, Routine } from './types'
import { addDays, parseDayPlan, planRuns, plannedInWeek, routineGroups, routinesForDay, safeWeekdays, startOfDay, startOfWeek, weekdayName, weekStartFor } from './weekdays'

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

describe('weeks', () => {
  it('starts on Sunday or Monday by language', () => {
    expect(weekStartFor('pt-BR')).toBe(0)
    expect(weekStartFor('en')).toBe(0)
    expect(weekStartFor('fr')).toBe(1)
    expect(weekStartFor('es')).toBe(1)
    expect(startOfWeek(monday, 1)).toBe(new Date(2026, 11, 14).getTime())
    expect(startOfWeek(monday, 0)).toBe(new Date(2026, 11, 13).getTime())
    const sunday = new Date(2026, 11, 20, 23).getTime()
    expect(startOfWeek(sunday, 1)).toBe(new Date(2026, 11, 14).getTime())
    expect(startOfWeek(sunday, 0)).toBe(new Date(2026, 11, 20).getTime())
    expect(addDays(new Date(2026, 11, 28).getTime(), 7)).toBe(new Date(2027, 0, 4).getTime())
  })

  it('counts the planned workouts of a week, one per routine per day', () => {
    const week = new Date(2026, 11, 14).getTime()
    const routines = [
      routine('a', { weekdays: [1, 3, 5] }),
      routine('b', { weekdays: [3] }),
      routine('ended', { weekdays: [2, 4], planUntil: new Date(2026, 11, 15).getTime() }),
      routine('free'),
    ]
    expect(plannedInWeek(routines, week)).toBe(5)
  })
})

describe('parseDayPlan', () => {
  it('reads the days cardio is planned for, with their end', () => {
    expect(parseDayPlan('{"weekdays":[3,1,3]}')).toEqual({ weekdays: [1, 3] })
    expect(parseDayPlan('{"weekdays":[1],"planUntil":50}')).toEqual({ weekdays: [1], planUntil: 50 })
  })
  it('is none when there is nothing planned or it cannot be read', () => {
    for (const text of [null, 'null', '{', '[]', '{"weekdays":[]}', '{"weekdays":[9]}']) expect(parseDayPlan(text)).toBeUndefined()
  })
})
