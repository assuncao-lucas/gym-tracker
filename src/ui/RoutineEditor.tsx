import { useLiveQuery } from 'dexie-react-hooks'
import { useState } from 'react'
import { repo } from '../data/instance'
import type { Routine } from '../domain/types'
import { usePrefs } from '../prefsContext'
import { Sheet } from './common'
import { ExercisePicker } from './ExercisePicker'

/** Create or edit a routine: its name and its exercises, in order. */
export function RoutineEditor({ routine, onClose }: { routine?: Routine; onClose(): void }) {
  const prefs = usePrefs()
  const { t } = prefs
  const exercises = useLiveQuery(() => repo.listExercises(), [], [])
  const exerciseById = new Map(exercises.map((e) => [e.id, e]))
  const [name, setName] = useState(routine?.name ?? '')
  const [ids, setIds] = useState<string[]>(routine?.exerciseIds ?? [])
  const [picking, setPicking] = useState(false)

  const visible = ids.filter((id) => exerciseById.has(id))
  const move = (index: number, by: number) => {
    const next = [...visible]
    const [item] = next.splice(index, 1)
    next.splice(index + by, 0, item)
    setIds(next)
  }

  if (picking) {
    return (
      <ExercisePicker
        inWorkout={new Set(visible)}
        onClose={() => setPicking(false)}
        onPick={(id) => {
          setIds([...visible, id])
          setPicking(false)
        }}
      />
    )
  }

  const canSave = name.trim() !== '' && visible.length > 0

  return (
    <Sheet title={routine ? t('routines.edit') : t('routines.new')} onClose={onClose}>
      <form
        className="form"
        onSubmit={async (e) => {
          e.preventDefault()
          if (!canSave) return
          await repo.saveRoutine({ id: routine?.id, name, exerciseIds: visible })
          onClose()
        }}
      >
        <label>
          {t('routines.name')}
          <input
            type="text"
            value={name}
            placeholder={t('routines.namePlaceholder')}
            enterKeyHint="done"
            onChange={(e) => setName(e.target.value)}
          />
        </label>

        <ol className="list routine-exercises">
          {visible.map((id, i) => (
            <li key={id}>
              <span className="routine-exercise-name">{prefs.exName(exerciseById.get(id)!)}</span>
              <button type="button" className="icon-button" disabled={i === 0} onClick={() => move(i, -1)} aria-label={t('routines.moveUp')}>
                ↑
              </button>
              <button
                type="button"
                className="icon-button"
                disabled={i === visible.length - 1}
                onClick={() => move(i, 1)}
                aria-label={t('routines.moveDown')}
              >
                ↓
              </button>
              <button
                type="button"
                className="icon-button"
                onClick={() => setIds(visible.filter((x) => x !== id))}
                aria-label={t('workout.removeExercise')}
              >
                ✕
              </button>
            </li>
          ))}
        </ol>
        <button type="button" className="button" onClick={() => setPicking(true)}>
          + {t('workout.addExercise')}
        </button>

        <button className="button primary" type="submit" disabled={!canSave}>
          {t('common.save')}
        </button>
        {routine && (
          <button
            type="button"
            className="button danger-text"
            onClick={async () => {
              if (!confirm(t('routines.confirmDelete', { name: routine.name }))) return
              await repo.deleteRoutine(routine.id)
              onClose()
            }}
          >
            {t('routines.delete')}
          </button>
        )}
      </form>
    </Sheet>
  )
}
