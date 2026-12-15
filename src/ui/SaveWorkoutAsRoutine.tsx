import { useState } from 'react'
import { repo } from '../data/instance'
import { usePrefs } from '../prefsContext'
import { RoutineEditor, type RoutineDraft } from './RoutineEditor'

/**
 * The way to keep a finished workout as a routine, from its summary and from the history: the
 * routine editor opens with the workout's exercises, to change before saving. Once saved, says
 * where the routine now is.
 */
export function SaveWorkoutAsRoutine({ workoutId, hint }: { workoutId: string; hint?: boolean }) {
  const { t } = usePrefs()
  const [draft, setDraft] = useState<RoutineDraft>()
  const [saved, setSaved] = useState<string>()
  if (saved) return <p className="save-routine-done">✓ {t('routines.savedFromWorkout', { name: saved })}</p>
  return (
    <>
      {hint && <p className="muted small save-routine-hint">{t('summary.saveRoutineHint')}</p>}
      <button className="button" onClick={async () => setDraft(await repo.routineDraftFromWorkout(workoutId))}>
        📋 {t('routines.saveFromWorkout')}
      </button>
      {draft && <RoutineEditor draft={draft} onClose={() => setDraft(undefined)} onSaved={setSaved} />}
    </>
  )
}
