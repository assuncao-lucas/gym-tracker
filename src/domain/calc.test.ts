import { describe, expect, it } from 'vitest'
import {
  weightForOtherReps,
  estimatedOneRepMax,
  fromDisplayWeight,
  parseDecimal,
  roundToStep,
  summarizeSets,
  toDisplayWeight,
  volumeKg,
  weightForReps,
} from './calc'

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

describe('weightForReps', () => {
  it('inverts the Epley estimate', () => {
    expect(weightForReps(100, 1)).toBe(100)
    expect(weightForReps(120, 6)).toBe(100) // 100 × (1 + 6/30) = 120
    for (const reps of [2, 5, 8, 12]) {
      expect(estimatedOneRepMax(weightForReps(140, reps), reps)).toBeCloseTo(140)
    }
  })
  it('is 0 for missing input', () => {
    expect(weightForReps(0, 5)).toBe(0)
    expect(weightForReps(100, 0)).toBe(0)
  })
})

describe('roundToStep', () => {
  it('rounds to the nearest plate step', () => {
    expect(roundToStep(83.3, 2.5)).toBe(82.5)
    expect(roundToStep(83.8, 2.5)).toBe(85)
    expect(roundToStep(183, 5)).toBe(185)
  })
})

describe('weightForOtherReps', () => {
  it('keeps the estimated 1RM, to a tenth of a kilo', () => {
    expect(weightForOtherReps(40, 8, 10)).toBe(38) // 1RM 50.7 → 38 for 10
    expect(weightForOtherReps(100, 5, 3)).toBe(106.1) // 1RM 116.7 → 106.06 for 3
    expect(weightForOtherReps(40, 10, 8)).toBe(42.1)
    expect(weightForOtherReps(2, 5, 12)).toBe(1.7)
  })

  it('leaves the load alone for the same reps, high reps, or no load', () => {
    expect(weightForOtherReps(40, 10, 10)).toBe(40)
    expect(weightForOtherReps(40, 10, 20)).toBe(40)
    expect(weightForOtherReps(40, 20, 10)).toBe(40)
    expect(weightForOtherReps(0, 10, 8)).toBe(0)
  })
})
