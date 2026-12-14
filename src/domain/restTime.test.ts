import { describe, expect, it } from 'vitest'
import { formatRest, parseRest, validRest } from './restTime'

describe('parseRest', () => {
  it('reads minutes:seconds or seconds', () => {
    expect(parseRest('2:30')).toBe(150)
    expect(parseRest(' 45 ')).toBe(45)
    expect(parseRest('3:05')).toBe(185)
    expect(parseRest('0:20')).toBe(20)
  })
  it('refuses zero, nonsense and too long', () => {
    expect(parseRest('0')).toBeNull()
    expect(parseRest('0:00')).toBeNull()
    expect(parseRest('-5')).toBeNull()
    expect(parseRest('1:75')).toBeNull()
    expect(parseRest('abc')).toBeNull()
    expect(parseRest('')).toBeNull()
    expect(parseRest('45:00')).toBeNull()
  })
})

describe('validRest', () => {
  it('accepts whole positive seconds up to 30 min', () => {
    expect(validRest(30)).toBe(true)
    expect(validRest(1800)).toBe(true)
    expect(validRest(0)).toBe(false)
    expect(validRest(1801)).toBe(false)
    expect(validRest(1.5)).toBe(false)
    expect(validRest(NaN)).toBe(false)
  })
})

describe('formatRest', () => {
  it('shows seconds, whole minutes or m:ss', () => {
    expect(formatRest(30)).toBe('30 s')
    expect(formatRest(120)).toBe('2 min')
    expect(formatRest(150)).toBe('2:30')
  })
})
