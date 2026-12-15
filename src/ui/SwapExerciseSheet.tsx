import { useLiveQuery } from 'dexie-react-hooks'
import { useState } from 'react'
import { repo } from '../data/instance'
import type { Exercise } from '../domain/types'
import { exerciseName, findExerciseNamed, findSimilarExercises, LANGUAGES } from '../i18n/translate'
import { usePrefs } from '../prefsContext'
import { Sheet } from './common'
import { ExerciseForm } from './ExerciseForm'
import { groupByMuscle, matchesSearch, nameFromSearch } from './exerciseList'

/**
 * Picks the exercise to do instead of `exercise` in the workout (the machine is taken), or in a
 * routine being edited: similar names first, then the same muscle group, then the rest; or a new
 * exercise. Exercises already in the workout (or routine) are shaded and tagged, and can still be
 * picked in a workout.
 */
export function SwapExerciseSheet({
  exercise,
  inWorkout,
  hasDone,
  inRoutine,
  onPick,
  onClose,
}: {
  exercise: Exercise
  inWorkout: ReadonlySet<string>
  /** Some of its sets are done: they stay with it, the others move. */
  hasDone: boolean
  /** Swapping in a routine being edited, not in a workout. */
  inRoutine?: boolean
  /** `created`: just made with "Create and swap", so already confirmed. */
  onPick(exerciseId: string, created?: boolean): void | Promise<void>
  onClose(): void
}) {
  const prefs = usePrefs()
  const { t } = prefs
  const exercises = useLiveQuery(() => repo.listExercises(), [], [])
  const [query, setQuery] = useState('')
  const [creating, setCreating] = useState(false)
  const name = prefs.exName(exercise)

  if (creating) {
    return (
      <Sheet title={t('exerciseForm.newTitle')} onClose={() => setCreating(false)}>
        <ExerciseForm
          initialName={nameFromSearch(query)}
          allExercises={exercises}
          actions={[
            {
              label: t('swap.createAndSwap'),
              primary: true,
              onSubmit: async (values) => {
                const created = await repo.createExercise(values)
                await onPick(created.id, true)
              },
              onUseExisting: async (existing) => {
                if (existing.id === exercise.id) setCreating(false)
                else await onPick(existing.id)
              },
            },
            { label: t('common.cancel'), onSubmit: () => setCreating(false) },
          ]}
        />
      </Sheet>
    )
  }

  const candidates = exercises.filter((e) => !e.archived && e.id !== exercise.id)
  const searching = query.trim() !== ''
  const similar = searching ? [] : findSimilarExercises(candidates, LANGUAGES.map((lang) => exerciseName(lang, exercise)), new Set(), 5)
  const shown = new Set(similar.map((e) => e.id))
  const sameGroup = searching ? [] : (groupByMuscle(prefs, candidates).find(([g]) => g === exercise.muscleGroup)?.[1] ?? []).filter((e) => !shown.has(e.id))
  const groups = groupByMuscle(
    prefs,
    candidates.filter((e) => (searching ? matchesSearch(prefs, e, query) : !shown.has(e.id) && e.muscleGroup !== exercise.muscleGroup)),
  )
  const exactMatch = searching && findExerciseNamed(exercises, query)
  const row = (e: Exercise) => {
    const added = inWorkout.has(e.id)
    return (
      <li key={e.id}>
        <button className={added ? 'list-row in-workout' : 'list-row'} onClick={() => void onPick(e.id)}>
          <span>{prefs.exName(e)}</span>
          {added && <span className="tag">{t(inRoutine ? 'picker.inRoutine' : 'picker.inWorkout')}</span>}
        </button>
      </li>
    )
  }

  return (
    <Sheet title={t('swap.title')} onClose={onClose}>
      <p className="muted">{t(inRoutine ? 'swap.pickRoutine' : 'swap.pick', { name })}</p>
      {hasDone && <p className="muted small">{t('swap.doneStay', { name })}</p>}
      <button className="button primary create-row" onClick={() => setCreating(true)}>
        + {searching && !exactMatch ? t('picker.createNamed', { name: query.trim() }) : t('picker.create')}
      </button>
      <input
        className="search"
        type="search"
        placeholder={t('common.search')}
        enterKeyHint="search"
        value={query}
        onChange={(e) => setQuery(e.target.value)}
        // Search hides the keyboard, so the results can be read
        onKeyDown={(e) => e.key === 'Enter' && e.currentTarget.blur()}
      />
      {similar.length > 0 && (
        <section>
          <h3 className="group-title">{t('swap.similar')}</h3>
          <ul className="list">{similar.map(row)}</ul>
        </section>
      )}
      {sameGroup.length > 0 && (
        <section>
          <h3 className="group-title">
            {t('swap.sameGroup')} · {t(`muscle.${exercise.muscleGroup}`)}
          </h3>
          <ul className="list">{sameGroup.map(row)}</ul>
        </section>
      )}
      {!searching && groups.length > 0 && <h3 className="group-title merge-all">{t('swap.others')}</h3>}
      {searching && groups.length === 0 && <p className="muted">{t('picker.noResults')}</p>}
      {groups.map(([group, list]) => (
        <section key={group}>
          <h3 className="group-title">{t(`muscle.${group}`)}</h3>
          <ul className="list">{list.map(row)}</ul>
        </section>
      ))}
    </Sheet>
  )
}
