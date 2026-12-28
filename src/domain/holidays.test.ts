import { describe, expect, it } from 'vitest'
import { costumeOn, easter, holidayOn } from './holidays'

const d = (y: number, m: number, day: number, h = 12) => new Date(y, m - 1, day, h)

describe('holidays', () => {
  it('computes Easter', () => {
    expect(easter(2025).toDateString()).toBe(d(2025, 4, 20).toDateString())
    expect(easter(2026).toDateString()).toBe(d(2026, 4, 5).toDateString())
    expect(easter(2027).toDateString()).toBe(d(2027, 3, 28).toDateString())
  })

  it('puts the Santa hat on from Dec 18 to Dec 26, at any hour', () => {
    expect(costumeOn(d(2026, 12, 17, 23))).toBeUndefined()
    expect(costumeOn(d(2026, 12, 18, 0))).toBe('santa')
    expect(costumeOn(d(2026, 12, 25))).toBe('santa')
    expect(costumeOn(d(2026, 12, 26, 23))).toBe('santa')
    expect(costumeOn(d(2026, 12, 27, 0))).toBeUndefined()
  })

  it('knows the other holidays, moving ones included, but shows only drawn costumes', () => {
    expect(holidayOn(d(2026, 12, 31))?.costume).toBe('tiara')
    expect(holidayOn(d(2027, 1, 2))?.costume).toBe('tiara')
    expect(holidayOn(d(2027, 1, 3))).toBeUndefined()
    // Carnival 2027: Saturday Feb 6 to Tuesday Feb 9 (Easter on Mar 28)
    expect(holidayOn(d(2027, 2, 6))?.costume).toBe('carnivalMask')
    expect(holidayOn(d(2027, 2, 9))?.costume).toBe('carnivalMask')
    expect(holidayOn(d(2027, 2, 10))).toBeUndefined()
    expect(holidayOn(d(2027, 3, 26))?.costume).toBe('bunnyEars')
    expect(holidayOn(d(2027, 6, 24))?.costume).toBe('strawHat')
    expect(holidayOn(d(2027, 10, 31))?.costume).toBe('witchHat')
    expect(costumeOn(d(2027, 6, 24))).toBeUndefined()
  })

  it('puts the Carnival mask on from Saturday to Shrove Tuesday', () => {
    expect(costumeOn(d(2027, 2, 5, 23))).toBeUndefined()
    expect(costumeOn(d(2027, 2, 6, 0))).toBe('carnivalMask')
    expect(costumeOn(d(2027, 2, 9, 23))).toBe('carnivalMask')
    expect(costumeOn(d(2027, 2, 10, 0))).toBeUndefined()
  })

  it('dresses the cats for New Year from Dec 30 to Jan 2', () => {
    expect(costumeOn(d(2026, 12, 29, 23))).toBeUndefined()
    expect(costumeOn(d(2026, 12, 30, 0))).toBe('tiara')
    expect(costumeOn(d(2027, 1, 1))).toBe('tiara')
    expect(costumeOn(d(2027, 1, 2, 23))).toBe('tiara')
    expect(costumeOn(d(2027, 1, 3, 0))).toBeUndefined()
  })
})
