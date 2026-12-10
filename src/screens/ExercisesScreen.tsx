import { useLiveQuery } from 'dexie-react-hooks'
import { useEffect, useState } from 'react'
import { repo } from '../data/instance'
import type { Exercise } from '../domain/types'
import { usePrefs } from '../prefsContext'
import { groupByMuscle, matchesSearch, nameFromSearch } from '../ui/exerciseList'
import { Sheet } from '../ui/common'
import { ExerciseForm } from '../ui/ExerciseForm'

export function ExercisesScreen() {
  const prefs = usePrefs()
  const { t } = prefs
  const exercises = useLiveQuery(() => repo.listExercises(), [], [])
  const inWorkout = useLiveQuery(
    async () => {
      const w = await repo.activeWorkout()
      return new Set(w ? (await repo.workoutExercises(w.id)).map((we) => we.exerciseId) : [])
    },
    [],
    new Set<string>(),
  )
  const [query, setQuery] = useState('')
  const [showArchived, setShowArchived] = useState(false)
  const [editing, setEditing] = useState<Exercise | null>(null)
  const [creating, setCreating] = useState(false)
  const [toast, setToast] = useState<string>()

  useEffect(() => {
    if (!toast) return
    const timer = setTimeout(() => setToast(undefined), 2500)
    return () => clearTimeout(timer)
  }, [toast])

  const addToWorkout = async (id: string) => {
    await repo.addExerciseToActiveWorkout(id)
    setToast(t('exercises.addedToWorkout'))
  }

  const visible = exercises.filter((e) => (showArchived || !e.archived) && matchesSearch(prefs, e, query))

  return (
    <div>
      <input
        className="search"
        type="search"
        placeholder={t('common.search')}
        value={query}
        onChange={(e) => setQuery(e.target.value)}
      />
      <div className="toolbar">
        <button className="button primary" onClick={() => setCreating(true)}>
          + {t('exercises.new')}
        </button>
        <label className="checkbox">
          <input type="checkbox" checked={showArchived} onChange={(e) => setShowArchived(e.target.checked)} />
          {t('exercises.showArchived')}
        </label>
      </div>

      {groupByMuscle(prefs, visible).map(([group, list]) => (
        <section key={group}>
          <h3 className="group-title">{t(`muscle.${group}`)}</h3>
          <ul className="list">
            {list.map((e) => (
              <li key={e.id}>
                <button className="list-row" onClick={() => setEditing(e)}>
                  <span className={e.archived ? 'muted' : undefined}>{prefs.exName(e)}</span>
                  {e.archived && <span className="tag">{t('exercises.archived')}</span>}
                  {!e.archived && inWorkout.has(e.id) && <span className="tag">{t('picker.inWorkout')}</span>}
                </button>
              </li>
            ))}
          </ul>
        </section>
      ))}

      {creating && (
        <Sheet title={t('exerciseForm.newTitle')} onClose={() => setCreating(false)}>
          <ExerciseForm
            initialName={nameFromSearch(query)}
            allExercises={exercises}
            actions={[
              {
                label: t('exerciseForm.create'),
                primary: true,
                onSubmit: async (values) => {
                  await repo.createExercise(values)
                  setCreating(false)
                },
              },
              {
                label: t('exerciseForm.createAndAdd'),
                onSubmit: async (values) => {
                  const created = await repo.createExercise(values)
                  setCreating(false)
                  await addToWorkout(created.id)
                },
              },
            ]}
          />
        </Sheet>
      )}

      {editing && (
        <Sheet title={t('exerciseForm.editTitle')} onClose={() => setEditing(null)}>
          <ExerciseForm
            initialName={prefs.exName(editing)}
            initialMuscleGroup={editing.muscleGroup}
            allExercises={exercises}
            editingId={editing.id}
            actions={[
              {
                label: t('common.save'),
                primary: true,
                onSubmit: async ({ name, muscleGroup }) => {
                  // Keep a built-in exercise translatable unless it was actually renamed.
                  const renamed = name !== prefs.exName({ builtinKey: editing.builtinKey })
                  await repo.updateExercise(editing.id, {
                    name: editing.builtinKey && !renamed ? undefined : name,
                    muscleGroup,
                  })
                  setEditing(null)
                },
              },
            ]}
          />
          <div className="button-column">
            {!editing.archived && (
              <button
                className="button"
                disabled={inWorkout.has(editing.id)}
                onClick={async () => {
                  await addToWorkout(editing.id)
                  setEditing(null)
                }}
              >
                {inWorkout.has(editing.id) ? t('exercises.inWorkout') : t('exercises.addToWorkout')}
              </button>
            )}
            {editing.builtinKey && editing.name && (
              <button
                className="button"
                onClick={async () => {
                  await repo.updateExercise(editing.id, { name: undefined })
                  setEditing(null)
                }}
              >
                {t('exercises.useStandardName')}
              </button>
            )}
            <button
              className="button danger-text"
              onClick={async () => {
                await repo.updateExercise(editing.id, { archived: !editing.archived })
                setEditing(null)
              }}
            >
              {editing.archived ? t('exercises.unarchive') : t('exercises.archive')}
            </button>
          </div>
        </Sheet>
      )}

      {toast && <div className="toast">{toast}</div>}
    </div>
  )
}
