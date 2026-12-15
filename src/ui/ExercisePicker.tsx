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
 *
 * With `onPickMany`, several can be ticked (in the order tapped) and added together; a new
 * exercise joins the ticked ones and the list comes back.
 */
export function ExercisePicker({
  inWorkout,
  onPick,
  onPickMany,
  addedTag,
  onClose,
}: {
  inWorkout: ReadonlySet<string>
  onPick?(exerciseId: string): void | Promise<void>
  onPickMany?(exerciseIds: string[]): void | Promise<void>
  /** The tag on exercises already in (default: "In workout"). */
  addedTag?: string
  onClose(): void
}) {
  const prefs = usePrefs()
  const { t } = prefs
  const exercises = useLiveQuery(() => repo.listExercises(), [], [])
  const [query, setQuery] = useState('')
  const [creating, setCreating] = useState(false)
  const [selected, setSelected] = useState<string[]>([])
  const many = onPickMany !== undefined
  const toggle = (id: string) => setSelected((s) => (s.includes(id) ? s.filter((x) => x !== id) : [...s, id]))

  if (creating) {
    return (
      <Sheet title={t('exerciseForm.newTitle')} onClose={() => setCreating(false)}>
        <ExerciseForm
          initialName={nameFromSearch(query)}
          allExercises={exercises}
          actions={[
            {
              label: t('exerciseForm.createAndAdd'),
              primary: true,
              onSubmit: async (values) => {
                const created = await repo.createExercise(values)
                if (many) {
                  setSelected((s) => [...s, created.id])
                  setQuery('')
                  setCreating(false)
                } else {
                  await onPick?.(created.id)
                }
              },
              onUseExisting: async (existing) => {
                if (many) {
                  // already in the workout/routine: nothing to add
                  if (!inWorkout.has(existing.id)) setSelected((s) => (s.includes(existing.id) ? s : [...s, existing.id]))
                  setQuery('')
                  setCreating(false)
                } else if (!inWorkout.has(existing.id)) {
                  await onPick?.(existing.id)
                } else {
                  setCreating(false)
                }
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
    <Sheet title={many ? t('picker.titleMany') : t('picker.title')} onClose={onClose}>
      <button className="button primary create-row" onClick={() => setCreating(true)}>
        + {query.trim() && !exactMatch ? t('picker.createNamed', { name: query.trim() }) : t('picker.create')}
      </button>
      <input
        className="search"
        type="search"
        placeholder={t('common.search')}
        value={query}
        onChange={(e) => setQuery(e.target.value)}
      />
      {groups.length === 0 && <p className="muted">{t('picker.noResults')}</p>}
      {groups.map(([group, list]) => (
        <section key={group}>
          <h3 className="group-title">{t(`muscle.${group}`)}</h3>
          <ul className="list">
            {list.map((e) => {
              const added = inWorkout.has(e.id)
              const ticked = selected.includes(e.id)
              return (
                <li key={e.id}>
                  <button
                    className={ticked ? 'list-row ticked' : 'list-row'}
                    disabled={added}
                    aria-pressed={many ? ticked : undefined}
                    onClick={() => (many ? toggle(e.id) : void onPick?.(e.id))}
                  >
                    <span>{prefs.exName(e)}</span>
                    {added && <span className="tag">{addedTag ?? t('picker.inWorkout')}</span>}
                    {many && !added && (
                      <span className={ticked ? 'pick-check ticked' : 'pick-check'} aria-hidden="true">
                        {ticked ? selected.indexOf(e.id) + 1 : ''}
                      </span>
                    )}
                  </button>
                </li>
              )
            })}
          </ul>
        </section>
      ))}
      {many && (
        <div className="sticky-actions single">
          <button className="button primary" disabled={selected.length === 0} onClick={() => void onPickMany(selected)}>
            {selected.length ? t('picker.addSelected', { count: selected.length }) : t('picker.tapToSelect')}
          </button>
        </div>
      )}
    </Sheet>
  )
}
