import { ladderSteps, plannedDrops, restLabel } from '../domain/routineImport'
import type { ExerciseTarget } from '../domain/types'
import type { Prefs } from '../prefsContext'

/** "3 × 12 · rest 1:00", or the parts of it the prescription has. */
export function prescriptionSummary(
  t: Prefs['t'],
  target: ExerciseTarget,
  weights?: Pick<Prefs, 'weightValue' | 'unit'>,
): string {
  const parts: string[] = []
  // planned reps as numbers ("12" or "12-10-8") come before a method in words
  const repsPlan = target.repsPlan?.some((n) => n > 0) ? target.repsPlan.map((n) => (n > 0 ? String(n) : '–')).join('-') : undefined
  const reps = repsPlan ?? target.reps
  if (target.sets && reps) parts.push(`${target.sets} × ${reps}`)
  else if (target.sets) parts.push(t('target.sets', { count: target.sets }))
  else if (reps) parts.push(reps)
  // drops the reps do not already say ("10+drop")
  const drops = plannedDrops(target)
  if (drops > 0 && !/drop/i.test(target.reps ?? '')) {
    const text = t(target.dropsOn === 'each' ? 'target.dropsEach' : 'target.drops', { count: drops })
    if (parts.length) parts[parts.length - 1] += ` ${text}`
    else parts.push(text)
  }
  if (weights && target.weightsPlan?.some((n) => n > 0))
    parts.push(`${target.weightsPlan.map((kg) => (kg > 0 ? weights.weightValue(kg) : '–')).join('-')}\u00a0${weights.unit}`)
  if (target.restSeconds !== undefined) parts.push(t('target.rest', { time: restLabel(target.restSeconds) }))
  return parts.join(' · ')
}

/** The lines under the summary: how a ladder method goes, then the trainer's notes. */
export function prescriptionDetails(t: Prefs['t'], target: ExerciseTarget): string[] {
  const ladder = ladderSteps(target.reps)
  return [
    ...(ladder ? [t('target.ladder', { steps: ladder.join('+'), total: ladder.reduce((a, b) => a + b, 0) })] : []),
    ...(target.notes ? [target.notes] : []),
  ]
}
