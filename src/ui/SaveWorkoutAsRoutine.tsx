import { useState } from 'react'
import { repo } from '../data/instance'
import { usePrefs } from '../prefsContext'
import { RoutineEditor, type RoutineDraft } from './RoutineEditor'

/**
 * The way to keep a finished workout as a routine, from its summary and from the history: the
 * routine editor opens with the workout's exercises, to change before saving. Once saved, says
 * where the routine now is (in a History card, only "Routine saved").
 */
export function SaveWorkoutAsRoutine({ workoutId, hint }: { workoutId: string; hint?: boolean }) {
  const { t } = usePrefs()
  const [draft, setDraft] = useState<RoutineDraft>()
  const [saved, setSaved] = useState<string>()
  // in a History card, just a check; in the summary (with the hint), also where the routine now is
  if (saved) return <p className="save-routine-done">✓ {hint ? t('routines.savedFromWorkout', { name: saved }) : t('routines.savedShort')}</p>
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
