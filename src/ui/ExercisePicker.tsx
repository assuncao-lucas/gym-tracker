import { useLiveQuery } from 'dexie-react-hooks'
import { useState } from 'react'
import { repo } from '../data/instance'
import { findExerciseNamed } from '../i18n/translate'
import { usePrefs } from '../prefsContext'
import { groupByMuscle, matchesSearch, nameFromSearch } from './exerciseList'
import { Sheet } from './common'
import { ExerciseForm } from './ExerciseForm'

/**
 * Choose an exercise to add to the workout, or create a new one: a new exercise is
 * saved to the exercise list and added to the workout in one step.
 */
export function ExercisePicker({
  inWorkout,
  onPick,
  onClose,
}: {
  inWorkout: ReadonlySet<string>
  onPick(exerciseId: string): void | Promise<void>
  onClose(): void
}) {
  const prefs = usePrefs()
  const { t } = prefs
  const exercises = useLiveQuery(() => repo.listExercises(), [], [])
  const [query, setQuery] = useState('')
  const [creating, setCreating] = useState(false)

  if (creating) {
    return (
      <Sheet title={t('exerciseForm.newTitle')} onClose={onClose}>
        <ExerciseForm
          initialName={nameFromSearch(query)}
          allExercises={exercises}
          actions={[
            {
              label: t('exerciseForm.createAndAdd'),
              primary: true,
              onSubmit: async (values) => {
                const created = await repo.createExercise(values)
                await onPick(created.id)
              },
            },
            { label: t('common.cancel'), onSubmit: () => setCreating(false) },
          ]}
        />
      </Sheet>
    )
  }

  const visible = exercises.filter((e) => !e.archived && matchesSearch(prefs, e, query))
  const groups = groupByMuscle(prefs, visible)
  const exactMatch = query.trim() !== '' && findExerciseNamed(exercises, query)

  return (
    <Sheet title={t('picker.title')} onClose={onClose}>
      <input
        className="search"
        type="search"
        placeholder={t('common.search')}
        value={query}
        onChange={(e) => setQuery(e.target.value)}
      />
      <button className="button primary create-row" onClick={() => setCreating(true)}>
        + {query.trim() && !exactMatch ? t('picker.createNamed', { name: query.trim() }) : t('picker.create')}
      </button>
      {groups.length === 0 && <p className="muted">{t('picker.noResults')}</p>}
      {groups.map(([group, list]) => (
        <section key={group}>
          <h3 className="group-title">{t(`muscle.${group}`)}</h3>
          <ul className="list">
            {list.map((e) => {
              const added = inWorkout.has(e.id)
              return (
                <li key={e.id}>
                  <button className="list-row" disabled={added} onClick={() => void onPick(e.id)}>
                    <span>{prefs.exName(e)}</span>
                    {added && <span className="tag">{t('picker.inWorkout')}</span>}
                  </button>
                </li>
              )
            })}
          </ul>
        </section>
      ))}
    </Sheet>
  )
}
