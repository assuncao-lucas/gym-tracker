import type { SetEntry, WeightUnit } from './types'

export const KG_PER_LB = 0.45359237

export function toDisplayWeight(kg: number, unit: WeightUnit): number {
  const value = unit === 'kg' ? kg : kg / KG_PER_LB
  return Math.round(value * 100) / 100
}

export function fromDisplayWeight(value: number, unit: WeightUnit): number {
  return unit === 'kg' ? value : value * KG_PER_LB
}

/**
 * Parses a number typed by the user. Accepts a comma as the decimal separator,
 * which is what the iPhone keypad gives in Portuguese (Brazil).
 * Returns undefined for empty or invalid input.
 */
export function parseDecimal(text: string): number | undefined {
  const cleaned = text.trim().replace(',', '.')
  if (cleaned === '' || !/^\d*\.?\d*$/.test(cleaned) || cleaned === '.') return undefined
  return Number(cleaned)
}

/** Estimated one-rep max (Epley). A single rep is its own 1RM. */
export function estimatedOneRepMax(weightKg: number, reps: number): number {
  if (reps <= 0 || weightKg <= 0) return 0
  if (reps === 1) return weightKg
  return weightKg * (1 + reps / 30)
}

export function volumeKg(sets: Pick<SetEntry, 'weightKg' | 'reps'>[]): number {
  return sets.reduce((sum, s) => sum + s.weightKg * s.reps, 0)
}

/**
 * A compact summary of sets, grouping consecutive sets of the same weight:
 * "80 kg × 8, 8, 7" or "80 kg × 8, 8 · 85 kg × 6".
 */
export function summarizeSets(
  sets: readonly Pick<SetEntry, 'weightKg' | 'reps'>[],
  formatWeight: (kg: number) => string,
): string {
  const groups: { weightKg: number; reps: number[] }[] = []
  for (const s of sets) {
    const last = groups[groups.length - 1]
    if (last && last.weightKg === s.weightKg) last.reps.push(s.reps)
    else groups.push({ weightKg: s.weightKg, reps: [s.reps] })
  }
  return groups.map((g) => `${formatWeight(g.weightKg)} × ${g.reps.join(', ')}`).join(' · ')
}

/**
 * The weight that should allow `reps` reps to failure for a given one-rep max: the inverse of
 * the Epley formula used by estimatedOneRepMax, so the two always agree.
 */
export function weightForReps(oneRepMaxKg: number, reps: number): number {
  if (oneRepMaxKg <= 0 || reps <= 0) return 0
  if (reps === 1) return oneRepMaxKg
  return oneRepMaxKg / (1 + reps / 30)
}

/**
 * The estimated 10RM shown to the user (the weight for 10 reps to failure) from an estimated 1RM,
 * by the same Epley formula. Records compare the 1RM inside: the 10RM is the same number scaled
 * (× 0.75), so the order of sets never changes; only what is shown does.
 */
export function tenRepMax(oneRepMaxKg: number): number {
  return weightForReps(oneRepMaxKg, 10)
}

/** The estimated 1RM behind a 10RM (the inverse of tenRepMax). */
export function oneRepMaxFromTen(tenRepMaxKg: number): number {
  return tenRepMaxKg * (1 + 10 / 30)
}

/** Above this many reps the Epley estimate is too loose to move a load by. */
export const EPLEY_MAX_REPS = 15

/**
 * The load for a different number of reps at the same effort: the same estimated 1RM (Epley),
 * rounded down to a plate step (on the safe side), as a set is filled in with a load one has.
 * Unchanged when the reps are the same, when either count is beyond EPLEY_MAX_REPS, or when
 * rounding would leave nothing.
 */
export function weightForOtherReps(weightKg: number, fromReps: number, toReps: number, stepKg: number): number {
  if (weightKg <= 0 || fromReps <= 0 || toReps <= 0 || fromReps === toReps) return weightKg
  if (fromReps > EPLEY_MAX_REPS || toReps > EPLEY_MAX_REPS) return weightKg
  const kg = Math.floor(weightForReps(estimatedOneRepMax(weightKg, fromReps), toReps) / stepKg + 1e-9) * stepKg
  return kg > 0 ? kg : weightKg
}

/** Rounds to the nearest multiple of `step` (e.g. 2.5 kg, the smallest usual plate pair). */
export function roundToStep(value: number, step: number): number {
  return Math.round(value / step) * step
}

/** Smallest weight jump for the unit: 2.5 kg or 5 lb (a pair of the smallest common plates). */
export const WEIGHT_STEP = { kg: 2.5, lb: 5 } as const
