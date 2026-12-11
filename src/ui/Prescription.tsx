import { prescriptionDetails, prescriptionSummary } from './prescriptionSummary'
import type { ExerciseTarget } from '../domain/types'
import type { Prefs } from '../prefsContext'

/** A routine's prescription for an exercise, with the trainer's notes. */
export function Prescription({ t, target }: { t: Prefs['t']; target: ExerciseTarget }) {
  const summary = prescriptionSummary(t, target)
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
