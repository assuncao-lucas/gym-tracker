import { useLiveQuery } from 'dexie-react-hooks'
import { useState } from 'react'
import { repo } from '../data/instance'
import { useNav } from '../nav'
import { usePrefs } from '../prefsContext'
import { Sheet } from '../ui/common'
import { ExerciseForm } from '../ui/ExerciseForm'
import { groupByMuscle, matchesSearch, nameFromSearch } from '../ui/exerciseList'
import { useExercisesInWorkout } from '../ui/useExercisesInWorkout'
import { useToast } from '../ui/useToast'
import { RoutineChips } from '../ui/RoutineChips'
import { guardNewWorkout } from '../ui/accountGate'
import type { MuscleGroup } from '../domain/types'

export function ExercisesScreen() {
  const prefs = usePrefs()
  const { t } = prefs
  const { openExercise } = useNav()
  const exercises = useLiveQuery(() => repo.listExercises(), [], [])
  const inWorkout = useExercisesInWorkout()
  const [query, setQuery] = useState('')
  const [showArchived, setShowArchived] = useState(false)
  const [creating, setCreating] = useState(false)
  const [toast, setToast] = useToast()

  const addToWorkout = async (id: string) => {
    if (!(await guardNewWorkout())) return
    await repo.addExerciseToActiveWorkout(id)
    setToast(t('exercises.addedToWorkout'))
  }

  const visible = exercises.filter((e) => (showArchived || !e.archived) && matchesSearch(prefs, e, query))
  // the muscle group shown, as in the routine catalogue (all of them when it has no exercise left)
  const [group, setGroup] = useState<MuscleGroup>()
  const grouped = groupByMuscle(prefs, visible)
  const shown = grouped.some(([g]) => g === group) ? group : undefined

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

      <RoutineChips groups={grouped.map(([g]) => g)} shown={shown} onChange={setGroup} label={t('exercises.filter')} all={t('exercises.all')} />
      {grouped.filter(([g]) => !shown || g === shown).map(([group, list]) => (
        <section key={group}>
          <h3 className="group-title">{t(`muscle.${group}`)}</h3>
          <ul className="list">
            {list.map((e) => (
              <li key={e.id} className="list-item">
                <button className="list-row" onClick={() => openExercise(e.id)}>
                  <span className={e.archived ? 'muted' : undefined}>{prefs.exName(e)}</span>
                  {e.archived && <span className="tag">{t('exercises.archived')}</span>}
                  {!e.archived && inWorkout.has(e.id) && <span className="tag">{t('picker.inWorkout')}</span>}
                </button>
                {!e.archived && !inWorkout.has(e.id) && (
                  <button
                    className="button small add-button"
                    aria-label={`${t('exercises.addToWorkout')}: ${prefs.exName(e)}`}
                    onClick={() => void addToWorkout(e.id)}
                  >
                    + {t('exercises.addShort')}
                  </button>
                )}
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
                onUseExisting: (existing) => {
                  // show it in the list instead
                  setQuery(prefs.exName(existing))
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
                onUseExisting: async (existing) => {
                  setCreating(false)
                  if (!inWorkout.has(existing.id)) await addToWorkout(existing.id)
                },
              },
            ]}
          />
        </Sheet>
      )}

      {toast && <div className="toast">{toast}</div>}
    </div>
  )
}
