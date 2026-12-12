import { prescriptionDetails, prescriptionSummary } from './prescriptionSummary'
import type { ExerciseTarget } from '../domain/types'
import type { Prefs } from '../prefsContext'

/** A routine's prescription for an exercise, with the trainer's notes. */
export function Prescription({ t, target, weights }: { t: Prefs['t']; target: ExerciseTarget; weights?: Pick<Prefs, 'weightValue' | 'unit'> }) {
  const summary = prescriptionSummary(t, target, weights)
  return (
    <div className="prescription small">
      {summary && <p>{summary}</p>}
      {prescriptionDetails(t, target).map((line, i) => (
        <p key={i} className="prescription-notes">
          {line}
        </p>
      ))}
    </div>
  )
}
