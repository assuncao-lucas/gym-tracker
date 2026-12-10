import { describe, expect, it } from 'vitest'
import { estimatedOneRepMax, fromDisplayWeight, parseDecimal, summarizeSets, toDisplayWeight, volumeKg } from './calc'

describe('parseDecimal', () => {
  it('accepts a dot or a comma as decimal separator', () => {
    expect(parseDecimal('82.5')).toBe(82.5)
    expect(parseDecimal('82,5')).toBe(82.5)
    expect(parseDecimal(' 100 ')).toBe(100)
    expect(parseDecimal('2,')).toBe(2)
  })
  it('rejects empty or non-numeric input', () => {
    for (const bad of ['', ' ', '.', 'abc', '1.2.3', '-5', '1e3']) expect(parseDecimal(bad)).toBeUndefined()
  })
})

describe('unit conversion', () => {
  it('round-trips pounds through the stored kilograms', () => {
    expect(toDisplayWeight(fromDisplayWeight(135, 'lb'), 'lb')).toBe(135)
    expect(toDisplayWeight(fromDisplayWeight(82.5, 'kg'), 'kg')).toBe(82.5)
  })
  it('converts 100 kg to about 220.46 lb', () => {
    expect(toDisplayWeight(100, 'lb')).toBe(220.46)
  })
})

describe('estimatedOneRepMax', () => {
  it('uses the Epley formula, and a single rep is its own max', () => {
    expect(estimatedOneRepMax(100, 1)).toBe(100)
    expect(estimatedOneRepMax(100, 10)).toBeCloseTo(133.33, 2)
    expect(estimatedOneRepMax(100, 0)).toBe(0)
  })
})

describe('volumeKg', () => {
  it('sums weight × reps', () => {
    expect(volumeKg([{ weightKg: 80, reps: 8 }, { weightKg: 85, reps: 6 }])).toBe(1150)
  })
})

describe('summarizeSets', () => {
  const kg = (w: number) => `${w} kg`
  it('groups consecutive sets of the same weight', () => {
    expect(summarizeSets([{ weightKg: 80, reps: 8 }, { weightKg: 80, reps: 8 }, { weightKg: 80, reps: 7 }], kg)).toBe(
      '80 kg × 8, 8, 7',
    )
    expect(summarizeSets([{ weightKg: 80, reps: 8 }, { weightKg: 85, reps: 6 }, { weightKg: 85, reps: 5 }], kg)).toBe(
      '80 kg × 8 · 85 kg × 6, 5',
    )
  })
  it('returns an empty string for no sets', () => {
    expect(summarizeSets([], kg)).toBe('')
  })
})
