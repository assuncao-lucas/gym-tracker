import { describe, expect, it } from 'vitest'
import { addMonths, compareMonths, dayKey, monthGrid, monthOf } from './calendar'

describe('calendar', () => {
  it('lays out December 2026 from Sunday and from Monday', () => {
    // 1 December 2026 is a Tuesday; the month has 31 days.
    const sunday = monthGrid({ year: 2026, month: 11 }, 0)
    expect(sunday[0].slice(0, 3)).toEqual([null, null, new Date(2026, 11, 1).getTime()])
    expect(sunday).toHaveLength(5)
    const monday = monthGrid({ year: 2026, month: 11 }, 1)
    expect(monday[0][0]).toBeNull()
    expect(monday[0][1]).toBe(new Date(2026, 11, 1).getTime())
    expect(monday.flat().filter((c) => c !== null)).toHaveLength(31)
    expect(monday.every((w) => w.length === 7)).toBe(true)
  })

  it('moves between months across years', () => {
    expect(addMonths({ year: 2026, month: 11 }, 1)).toEqual({ year: 2027, month: 0 })
    expect(addMonths({ year: 2026, month: 0 }, -1)).toEqual({ year: 2025, month: 11 })
    expect(compareMonths({ year: 2026, month: 1 }, { year: 2025, month: 11 })).toBeGreaterThan(0)
    expect(monthOf(new Date(2026, 4, 31, 23, 59).getTime())).toEqual({ year: 2026, month: 4 })
  })

  it('keys days by local date', () => {
    expect(dayKey(new Date(2026, 0, 5, 23, 30).getTime())).toBe('2026-01-05')
  })
})
