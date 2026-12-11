import { ladderSteps, restLabel } from '../domain/routineImport'
import type { ExerciseTarget } from '../domain/types'
import type { Prefs } from '../prefsContext'

/** "3 × 12 · rest 1:00", or the parts of it the prescription has. */
export function prescriptionSummary(t: Prefs['t'], target: ExerciseTarget): string {
  const parts: string[] = []
  if (target.sets && target.reps) parts.push(`${target.sets} × ${target.reps}`)
  else if (target.sets) parts.push(t('target.sets', { count: target.sets }))
  else if (target.reps) parts.push(target.reps)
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
