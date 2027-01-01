import { useState, type ReactNode } from 'react'
import { PastWorkoutSheet } from './PastWorkoutSheet'
import { WorkoutSummary } from './WorkoutSummary'

/** What opens the past workout sheet (see PastWorkoutSheet), and the sheets (render `sheets` once). */
export interface PastWorkoutSheets {
  /** Opens it, on this day (YYYY-MM-DD) when given and no draft is waiting. */
  open(date?: string): void
  sheets: ReactNode
}

/**
 * The past workout sheet, then its summary with its records (as a workout just finished shows them,
 * without the offer to update the routines' plans from it: that is for the latest workout).
 */
export function usePastWorkout(): PastWorkoutSheets {
  const [opened, setOpened] = useState<{ date?: string } | null>(null)
  const [saved, setSaved] = useState<string>()
  const sheets = (
    <>
      {opened && (
        <PastWorkoutSheet
          date={opened.date}
          onClose={() => setOpened(null)}
          onSaved={(id) => {
            setOpened(null)
            setSaved(id)
          }}
        />
      )}
      {saved && <WorkoutSummary workoutId={saved} celebrate planUpdate={false} onClose={() => setSaved(undefined)} />}
    </>
  )
  return { open: (date) => setOpened({ date }), sheets }
}
